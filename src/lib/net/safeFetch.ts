import "server-only";
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";

/**
 * SSRF 방어가 들어간 HTML 가져오기 (읽기 모드 전용).
 * - http/https, 기본 포트(80/443)만 허용
 * - DNS 조회 결과가 사설·루프백·링크로컬 등 내부 주소면 차단 (연결 시점 lookup 에서 검사 → DNS 리바인딩 방지)
 * - 리다이렉트는 직접 따라가며 매 단계 다시 검사 (최대 5번)
 * - 전체 시간 제한, 응답 크기 제한, HTML 만 허용
 */

export class SafeFetchError extends Error {
  constructor(
    public readonly reason: "blocked" | "timeout" | "too_large" | "not_html" | "http" | "network",
    message: string,
  ) {
    super(message);
    this.name = "SafeFetchError";
  }
}

const BLOCKED = new net.BlockList();
for (const [addr, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  BLOCKED.addSubnet(addr, prefix, "ipv4");
}
for (const [addr, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["64:ff9b::", 96],
  ["100::", 64],
  ["2001:db8::", 32],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  BLOCKED.addSubnet(addr, prefix, "ipv6");
}

export function isBlockedIp(ip: string): boolean {
  const v = net.isIP(ip);
  if (v === 4) return BLOCKED.check(ip, "ipv4");
  if (v === 6) {
    const lower = ip.toLowerCase();
    // IPv4-mapped (::ffff:10.0.0.1) 은 IPv4 규칙으로 검사
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return BLOCKED.check(mapped[1], "ipv4");
    if (lower.startsWith("::ffff:")) return true;
    return BLOCKED.check(lower, "ipv6");
  }
  return true;
}

const BLOCKED_HOST_RE = /(^localhost$|\.localhost$|\.local$|\.internal$|\.lan$|\.home\.arpa$)/i;

/** URL 형식·호스트 1차 검사 (IP 리터럴은 여기서, 도메인은 연결 시 lookup 에서 검사) */
export function assertPublicUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new SafeFetchError("blocked", "올바른 주소가 아니에요.");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new SafeFetchError("blocked", "http/https 주소만 열 수 있어요.");
  if (u.username || u.password) throw new SafeFetchError("blocked", "허용되지 않는 주소예요.");
  if (u.port && u.port !== "80" && u.port !== "443") throw new SafeFetchError("blocked", "허용되지 않는 포트예요.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (BLOCKED_HOST_RE.test(host) || !host.includes(".") && !net.isIP(host)) {
    throw new SafeFetchError("blocked", "내부 주소는 열 수 없어요.");
  }
  if (net.isIP(host) && isBlockedIp(host)) throw new SafeFetchError("blocked", "내부 주소는 열 수 없어요.");
  return u;
}

/** 연결 직전 DNS 결과를 검사하는 lookup (모든 주소가 공인 IP 여야 통과) */
const safeLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { all: true, family: options.family }, (err, addresses) => {
    if (err) return callback(err, "", 4);
    const list = addresses as dns.LookupAddress[];
    if (!list.length || list.some((a) => isBlockedIp(a.address))) {
      return callback(Object.assign(new Error("blocked address"), { code: "EBLOCKED" }), "", 4);
    }
    if (options.all) {
      (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list);
    } else {
      callback(null, list[0].address, list[0].family);
    }
  });
};

export interface SafeFetchResult {
  finalUrl: string;
  html: string;
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

function charsetOf(contentType: string, head: Buffer): string {
  const fromHeader = contentType.match(/charset=["']?([\w-]+)/i)?.[1];
  if (fromHeader) return fromHeader.toLowerCase();
  const sniff = head.subarray(0, 4096).toString("latin1");
  const fromMeta = sniff.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1];
  return (fromMeta ?? "utf-8").toLowerCase();
}

function decodeBody(buf: Buffer, contentType: string): string {
  const cs = charsetOf(contentType, buf);
  try {
    return new TextDecoder(cs === "ks_c_5601-1987" ? "euc-kr" : cs).decode(buf);
  } catch {
    return new TextDecoder("utf-8").decode(buf);
  }
}

function requestOnce(
  u: URL,
  deadline: number,
  maxBytes: number,
): Promise<{ status: number; location?: string; contentType: string; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return reject(new SafeFetchError("timeout", "원문 사이트 응답이 너무 늦어요."));
    const mod = u.protocol === "https:" ? https : http;
    const req = mod.request(
      u,
      {
        method: "GET",
        lookup: safeLookup,
        headers: {
          "User-Agent": UA,
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
          "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.5",
          "Accept-Encoding": "gzip, deflate, br",
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const contentType = String(res.headers["content-type"] ?? "");
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          return resolve({ status, location: res.headers.location, contentType, body: Buffer.alloc(0) });
        }
        if (status >= 400) {
          res.resume();
          return reject(new SafeFetchError("http", `원문 사이트가 접근을 막았어요(${status}).`));
        }
        if (contentType && !/html|xml/i.test(contentType)) {
          res.resume();
          return reject(new SafeFetchError("not_html", "기사 페이지가 아니라서 본문을 보여드릴 수 없어요."));
        }
        const declared = Number(res.headers["content-length"] ?? 0);
        if (declared > maxBytes * 4) {
          res.destroy();
          return reject(new SafeFetchError("too_large", "기사 페이지가 너무 커요."));
        }

        const enc = String(res.headers["content-encoding"] ?? "").toLowerCase();
        const stream =
          enc === "gzip" || enc === "x-gzip"
            ? res.pipe(zlib.createGunzip())
            : enc === "deflate"
              ? res.pipe(zlib.createInflate())
              : enc === "br"
                ? res.pipe(zlib.createBrotliDecompress())
                : res;
        const chunks: Buffer[] = [];
        let size = 0;
        stream.on("data", (c: Buffer) => {
          size += c.length;
          if (size > maxBytes) {
            req.destroy();
            stream.destroy();
            reject(new SafeFetchError("too_large", "기사 페이지가 너무 커요."));
            return;
          }
          chunks.push(c);
        });
        stream.on("end", () => resolve({ status, contentType, body: Buffer.concat(chunks) }));
        stream.on("error", () => reject(new SafeFetchError("network", "원문을 읽는 중 연결이 끊겼어요.")));
      },
    );
    req.setTimeout(remaining, () => req.destroy(new SafeFetchError("timeout", "원문 사이트 응답이 너무 늦어요.")));
    req.on("error", (err) => {
      if (err instanceof SafeFetchError) return reject(err);
      const code = (err as NodeJS.ErrnoException).code;
      reject(
        code === "EBLOCKED"
          ? new SafeFetchError("blocked", "내부 주소는 열 수 없어요.")
          : new SafeFetchError("network", "원문 사이트에 연결하지 못했어요."),
      );
    });
    req.end();
  });
}

export async function safeFetchHtml(
  rawUrl: string,
  { timeoutMs = 8_000, maxBytes = 3 * 1024 * 1024, maxRedirects = 5 } = {},
): Promise<SafeFetchResult> {
  const deadline = Date.now() + timeoutMs;
  let current = assertPublicUrl(rawUrl);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const r = await requestOnce(current, deadline, maxBytes);
    if (r.location) {
      current = assertPublicUrl(new URL(r.location, current).toString());
      continue;
    }
    return { finalUrl: current.toString(), html: decodeBody(r.body, r.contentType) };
  }
  throw new SafeFetchError("http", "원문 주소가 너무 여러 번 옮겨졌어요.");
}
