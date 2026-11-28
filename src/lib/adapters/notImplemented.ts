export class NotImplementedError extends Error {
  constructor(feature: string, phase: number) {
    super(`${feature}: Phase ${phase}에서 구현 예정`);
    this.name = "NotImplementedError";
  }
}
