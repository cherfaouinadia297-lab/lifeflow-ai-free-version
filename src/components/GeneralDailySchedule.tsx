import { useEffect, useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Plus, Sparkles, Check, Clock } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { TaskCard } from './TaskCard';
import { useStore } from '@/lib/store';
import { makeI18n } from '@/lib/i18n';
import { todayLocal } from '@/lib/local-date';
import { minutes, occursOn, reviewSchedule } from '@/lib/schedule-rules';
import { generateDailyPlan } from '@/lib/daily-plan.functions';
import type { Task } from '@/lib/types';
import { toast } from 'sonner';

export function GeneralDailySchedule({ date, onAdd, onEdit }: { date: string; onAdd: (time: string) => void; onEdit: (task: Task) => void }) {
  const { state, applySchedule } = useStore();
  const { t } = makeI18n(state.language);
  const [now, setNow] = useState<Date | null>(null);
  const [workingStart, setWorkingStart] = useState('08:00');
  const [workingEnd, setWorkingEnd] = useState('22:00');
  const [breakMinutes, setBreakMinutes] = useState(15);
  const generate = useServerFn(generateDailyPlan);
  const plan = useMutation({ mutationFn: generate });
  useEffect(() => { const tick = () => setNow(new Date()); tick(); const id = window.setInterval(tick, 60_000); return () => window.clearInterval(id); }, []);
  useEffect(() => { plan.reset(); }, [date]);
  const review = useMemo(() => plan.data ? reviewSchedule(plan.data.changes, state.tasks) : null, [plan.data, state.tasks]);
  const items = state.tasks.filter((task) => occursOn(task, date)).sort((a,b) => a.startTime.localeCompare(b.startTime));
  const settingsValid = minutes(workingEnd) > minutes(workingStart) && Number.isInteger(breakMinutes) && breakMinutes >= 0 && breakMinutes <= 60;
  const proposalValid = !!plan.data && plan.data.changes.every((c) => {
    const original = state.tasks.find((task) => task.id === c.taskId);
    return original && c.date === date && original.date <= date && minutes(c.startTime) >= minutes(workingStart) && minutes(c.endTime) <= minutes(workingEnd) && minutes(c.endTime)-minutes(c.startTime) === minutes(original.endTime)-minutes(original.startTime);
  }) && plan.data.changes.slice().sort((a,b) => a.startTime.localeCompare(b.startTime)).every((c,index,all) => index === 0 || minutes(c.startTime)-minutes(all[index-1].endTime) >= breakMinutes);
  return <div className="space-y-5">
    <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
      <h2 className="font-display text-lg font-bold">{t('schedule.general')}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t('schedule.generalHint')}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div><Label htmlFor="working-start">{t('schedule.workingStart')}</Label><Input id="working-start" type="time" value={workingStart} onChange={(e) => { setWorkingStart(e.target.value); plan.reset(); }} /></div>
        <div><Label htmlFor="working-end">{t('schedule.workingEnd')}</Label><Input id="working-end" type="time" value={workingEnd} onChange={(e) => { setWorkingEnd(e.target.value); plan.reset(); }} /></div>
        <div><Label htmlFor="break-minutes">{t('schedule.breakMinutes')}</Label><Input id="break-minutes" type="number" min={0} max={60} value={breakMinutes} onChange={(e) => { setBreakMinutes(Number(e.target.value)); plan.reset(); }} /></div>
      </div>
      <Button className="mt-4 bg-gradient-primary" disabled={plan.isPending || !settingsValid || !state.tasks.some((task) => !task.completed && task.repeat === 'none' && task.date <= date)} onClick={() => plan.mutate({ data: { date, language: state.language, workingStart, workingEnd, breakMinutes, tasks: state.tasks.map(({id,title,date,startTime,endTime,repeat,completed}) => ({id,title,date,startTime,endTime,repeat,completed})) } })}><Sparkles className="me-2 h-4 w-4" />{t(plan.isPending ? 'schedule.generating' : 'schedule.generate')}</Button>
      <p className="mt-3 text-xs text-muted-foreground">{t('schedule.aiLimit')}</p>
      {plan.isError && <p role="alert" className="mt-3 text-sm text-destructive">{t('schedule.aiError')}</p>}
      {plan.data && <div className="mt-4 space-y-3 rounded-xl border border-border bg-background p-4" aria-label={t('schedule.review')}>
        <h3 className="font-semibold">{t('schedule.review')}</h3>
        <p className="whitespace-pre-wrap text-sm text-muted-foreground">{plan.data.explanation}</p>
        {plan.data.changes.map((c) => <div key={c.taskId} className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm"><strong>{state.tasks.find((task) => task.id === c.taskId)?.title ?? c.taskId}</strong><div dir="ltr">{state.tasks.find((task) => task.id === c.taskId)?.startTime} → {c.startTime}–{c.endTime}</div></div>)}
        {(!review?.valid || !proposalValid) && <p role="alert" className="text-sm text-destructive">{t('schedule.planConflict')} {review?.conflicts.join(', ')}</p>}
        <Button disabled={!review?.valid || !proposalValid} onClick={() => { const latest = reviewSchedule(plan.data!.changes, state.tasks); if (!latest.valid || !proposalValid) return; applySchedule(plan.data!.changes); plan.reset(); toast.success(t('schedule.applied')); }}><Check className="me-2 h-4 w-4" />{t('schedule.apply')}</Button>
      </div>}
    </div>
    <div className="max-h-[900px] overflow-y-auto rounded-2xl border border-border bg-card shadow-soft" aria-label={t('schedule.general')}>
      {Array.from({ length:24 },(_,hour) => {
        const time = `${String(hour).padStart(2,'0')}:00`;
        const active = date === todayLocal() && now?.getHours() === hour;
        const starts = items.filter((task) => Math.floor(minutes(task.startTime)/60) === hour);
        const continues = items.filter((task) => minutes(task.startTime) < hour*60 && minutes(task.endTime) > hour*60);
        return <section key={hour} data-testid={`hour-${hour}`} className={`grid min-h-28 grid-cols-[64px_minmax(0,1fr)] gap-3 border-b border-border p-3 sm:grid-cols-[90px_minmax(0,1fr)] ${active ? 'bg-primary/5 ring-1 ring-inset ring-primary/40' : ''}`}>
          <div className="pt-2 text-center"><span dir="ltr" className={`font-mono text-sm ${active ? 'font-bold text-primary' : 'text-muted-foreground'}`}>{time}</span>{active && <div className="mt-1 text-xs text-primary">{t('schedule.now')}</div>}</div>
          <div className="min-w-0 space-y-2">{starts.map((task) => <TaskCard key={task.id} task={task} onEdit={onEdit}/>)}{continues.map((task) => <div key={task.id} className="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-secondary/40 p-2 text-xs text-muted-foreground"><Clock className="h-3 w-3 shrink-0"/><span className="truncate">{task.title} · {task.startTime}–{task.endTime}</span></div>)}<Button variant="ghost" size="sm" aria-label={t('schedule.addAt',{time})} onClick={() => onAdd(time)}><Plus className="me-1 h-3 w-3"/>{t('schedule.addAt',{time})}</Button></div>
        </section>;
      })}
    </div>
  </div>;
}
