import { useMemo, useState } from 'react';
import { Bell, Cake, Calendar, ExternalLink, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatDateBR, getSectorName, MONTHS, todayISO } from '../../lib/formatters';

export function FloatingNotifications() {
  const { state, isOperational, motoristasSector, navigate } = useApp();

  const [birthdaysOpen, setBirthdaysOpen] = useState(true);
  const [remindersOpen, setRemindersOpen] = useState(true);

  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentDay = now.getDate();
  const today = todayISO();

  const monthBirthdays = useMemo(() => {
    return state.employees
      .filter((emp) => {
        if (emp.status !== 'ativo') return false;
        if (isOperational && emp.sectorId !== motoristasSector?.id) return false;
        if (!emp.birthDate || !/^\d{4}-\d{2}-\d{2}/.test(emp.birthDate)) return false;
        const m = Number(emp.birthDate.slice(5, 7));
        return m === currentMonth;
      })
      .map((emp) => {
        const day = Number(emp.birthDate.slice(8, 10));
        const month = Number(emp.birthDate.slice(5, 7));
        return {
          id: emp.id,
          name: emp.name,
          sector: getSectorName(state.sectors, emp.sectorId),
          day,
          dateLabel: `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`,
          isToday: day === currentDay
        };
      })
      .sort((a, b) => a.day - b.day || a.name.localeCompare(b.name, 'pt-BR'));
  }, [state.employees, state.sectors, isOperational, motoristasSector, currentMonth, currentDay]);

  const sortedReminders = useMemo(() => {
    if (isOperational) return [];
    return [...state.reminders].sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (a.date && b.date) return a.date.localeCompare(b.date);
      if (a.date) return -1;
      if (b.date) return 1;
      return a.title.localeCompare(b.title, 'pt-BR');
    });
  }, [state.reminders, isOperational]);

  const pendingRemindersCount = useMemo(
    () => sortedReminders.filter((r) => !r.done).length,
    [sortedReminders]
  );

  return (
    <div className="no-print fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2.5 max-w-[calc(100vw-2rem)]">
      {/* Reminders Floating Panel */}
      {!isOperational && remindersOpen && sortedReminders.length > 0 && (
        <div className="w-80 max-w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between gap-2 bg-[#071b36] px-3.5 py-2.5 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <Bell className="h-4 w-4 text-[#e0b85a] shrink-0" />
              <span className="text-xs font-bold truncate">
                Lembretes ({pendingRemindersCount} pendente{pendingRemindersCount === 1 ? '' : 's'})
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => navigate('reminders')}
                title="Abrir aba Lembretes"
                className="rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setRemindersOpen(false)}
                aria-label="Fechar notificação de lembretes"
                className="rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-[var(--border-subtle)]">
            {sortedReminders.map((rem) => {
              const isOverdue = !rem.done && Boolean(rem.date) && rem.date < today;
              const isDueToday = !rem.done && Boolean(rem.date) && rem.date === today;
              const info = rem.notes || (rem.text && rem.text !== rem.title ? rem.text : '');
              return (
                <div
                  key={rem.id}
                  className={`px-3.5 py-2.5 text-xs ${
                    rem.done ? 'opacity-60 bg-[var(--bg-subtle)]/30' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`font-semibold text-[var(--text-primary)] ${
                        rem.done ? 'line-through' : ''
                      }`}
                    >
                      {rem.title}
                    </span>
                    {rem.date && (
                      <span
                        className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono-num text-[10px] font-bold ${
                          isOverdue
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            : isDueToday
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <Calendar className="h-2.5 w-2.5" />
                        {formatDateBR(rem.date)}
                      </span>
                    )}
                  </div>
                  {info && (
                    <p className="mt-1 text-[11px] text-[var(--text-secondary)] line-clamp-2">
                      {info}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Birthdays Floating Panel */}
      {birthdaysOpen && monthBirthdays.length > 0 && (
        <div className="w-80 max-w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-[#0b3b6e] to-[#071b36] px-3.5 py-2.5 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <Cake className="h-4 w-4 text-[#e0b85a] shrink-0" />
              <span className="text-xs font-bold truncate">
                Aniversariantes de {MONTHS[currentMonth - 1]} ({monthBirthdays.length})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setBirthdaysOpen(false)}
              aria-label="Fechar notificação de aniversariantes"
              className="rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="max-h-52 overflow-y-auto divide-y divide-[var(--border-subtle)]">
            {monthBirthdays.map((b) => (
              <div
                key={b.id}
                className={`flex items-center justify-between gap-2 px-3.5 py-2 text-xs ${
                  b.isToday ? 'bg-amber-50/80 dark:bg-amber-950/25' : ''
                }`}
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--text-primary)] truncate flex items-center gap-1.5">
                    <span className="truncate">{b.name}</span>
                    {b.isToday && (
                      <span className="shrink-0 rounded-full bg-amber-500 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                        Hoje!
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] truncate">{b.sector}</div>
                </div>
                <span className="shrink-0 font-mono-num rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-bold text-[#0b3b6e] dark:text-blue-300">
                  {b.dateLabel}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Persistent Reopen Triggers */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setBirthdaysOpen((v) => !v)}
          className="inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-lg hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
          title="Abrir ou fechar aniversariantes do mês"
        >
          <Cake className="h-4 w-4 text-amber-500" />
          <span>Aniversariantes</span>
          <span className="font-mono-num rounded-full bg-[#0b3b6e] px-1.5 py-0.5 text-[10px] font-bold text-white">
            {monthBirthdays.length}
          </span>
        </button>

        {!isOperational && (
          <button
            type="button"
            onClick={() => setRemindersOpen((v) => !v)}
            className="inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-lg hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
            title="Abrir ou fechar lembretes"
          >
            <Bell className="h-4 w-4 text-[#0b3b6e] dark:text-blue-400" />
            <span>Lembretes</span>
            <span className="font-mono-num rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
              {pendingRemindersCount}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
