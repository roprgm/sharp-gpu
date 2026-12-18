export function assertDimension(axis: "width" | "height", value: number) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    const received =
      typeof value === "number" || value === null ? value : typeof value;
    throw new RangeError(`${axis} must be a positive integer, got ${received}`);
  }
}
