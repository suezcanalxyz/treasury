export class PositionManager {
  recordEntry(position) {
    return { ...position, id: `pos-${Date.now()}` };
  }

  recordExit(position) {
    return { ...position, closedAt: Date.now() };
  }
}
