import type { Task } from './types';

export function minutes(time: string): number {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

export function occursOn(task: Pick<Task, 'date' | 'repeat'>, date: string): boolean {
  if (task.date === date) return true;
  if (date < task.date || task.repeat === 'none') return false;
  if (task.repeat === 'daily') return true;
  return new Date(`${task.date}T12:00:00`).getDay() === new Date(`${date}T12:00:00`).getDay();
}

export function validateActivity(task: Pick<Task, 'date' | 'startTime' | 'endTime'>): boolean {
  const date = new Date(`${task.date}T12:00:00`);
  return /^\d{4}-\d{2}-\d{2}$/.test(task.date) && !isNaN(date.getTime()) &&
    date.getFullYear() === Number(task.date.slice(0, 4)) && date.getMonth() + 1 === Number(task.date.slice(5, 7)) &&
    date.getDate() === Number(task.date.slice(8, 10)) &&
    Number.isFinite(minutes(task.startTime)) && minutes(task.endTime) > minutes(task.startTime);
}

export function conflictsFor(candidate: Pick<Task, 'id' | 'date' | 'startTime' | 'endTime' | 'repeat'>, tasks: Task[]): Task[] {
  // Weekly and daily recurrences share a weekly pattern. Include future start dates too.
  return tasks.filter((t) => {
    if (t.id === candidate.id) return false;
    if (minutes(candidate.startTime) >= minutes(t.endTime) || minutes(t.startTime) >= minutes(candidate.endTime)) return false;
    if (candidate.repeat === 'none') return occursOn(t, candidate.date);
    if (t.repeat === 'none') return occursOn(candidate, t.date);
    if (candidate.repeat === 'daily' || t.repeat === 'daily') return true;
    return new Date(`${t.date}T12:00:00`).getDay() === new Date(`${candidate.date}T12:00:00`).getDay();
  });
}

export interface ScheduleChange { taskId: string; date: string; startTime: string; endTime: string }

export function reviewSchedule(changes: ScheduleChange[], tasks: Task[]): { valid: boolean; conflicts: string[]; tasks: Task[] } {
  const ids = new Set<string>();
  const conflicts: string[] = [];
  const next = tasks.map((task) => {
    const change = changes.find((c) => c.taskId === task.id);
    return change ? { ...task, date: change.date, startTime: change.startTime, endTime: change.endTime, notified: false } : task;
  });
  for (const change of changes) {
    const original = tasks.find((t) => t.id === change.taskId);
    const candidate = next.find((t) => t.id === change.taskId);
    if (!original || original.completed || original.repeat !== 'none' || ids.has(change.taskId) || !candidate || !validateActivity(candidate)) {
      conflicts.push(change.taskId);
    } else if (conflictsFor(candidate, next).length) {
      conflicts.push(candidate.title);
    }
    ids.add(change.taskId);
  }
  return { valid: changes.length > 0 && conflicts.length === 0, conflicts, tasks: next };
}
