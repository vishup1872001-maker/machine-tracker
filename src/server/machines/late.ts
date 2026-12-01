/** A machine is late once its target dispatch date has passed and it has not been dispatched. */
export function isLate(m: { targetDispatchDate: Date; dispatchedAt: Date | null }, today: Date): boolean {
  return m.dispatchedAt === null && today.getTime() > m.targetDispatchDate.getTime();
}

export function daysLate(targetDispatchDate: Date, today: Date): number {
  return Math.max(0, Math.round((today.getTime() - targetDispatchDate.getTime()) / 86_400_000));
}
