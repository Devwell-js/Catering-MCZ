import { useEffect, useMemo, useState } from 'react';
import { Calculator, Clock, Download, Moon, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useToast } from '../../context/ToastContext';
import {
  calcNightShiftClient,
  exportCSV,
  formatDateBR,
  timeMinutes,
  todayISO
} from '../../lib/formatters';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Field, Input, Select } from '../../components/ui/Input';
import { PageHeader } from '../../components/ui/PageHeader';

interface NightCalculation {
  totalMinutes: number;
  dayMinutes: number;
  nightClockMinutes: number;
  reducedNightHours: number;
  reducedNightMinutes: number;
  bonusMinutes: number;
  crossedMidnight: boolean;
}

interface SavedNightEntry {
  id: string;
  employeeName: string;
  date: string;
  entry: string;
  exit: string;
  totalMinutes: number;
  dayMinutes: number;
  nightClockMinutes: number;
  reducedNightHours: number;
  reducedNightMinutes: number;
  bonusMinutes: number;
}

const STORAGE_KEY = 'mcz-night-shift-history';

const PRESETS = [
  { label: '22:00 às 05:00', entry: '22:00', exit: '05:00' },
  { label: '22:00 às 07:00', entry: '22:00', exit: '07:00' },
  { label: '23:00 às 05:00', entry: '23:00', exit: '05:00' },
  { label: '01:00 às 07:00', entry: '01:00', exit: '07:00' },
  { label: '21:00 às 06:00', entry: '21:00', exit: '06:00' }
];

function formatMinutesHM(totalMin: number): string {
  const rounded = Math.max(0, Math.round(totalMin));
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return `${String(h).padStart(2, '0')}h${String(m).padStart(2, '0')}m`;
}

function formatDecimalHours(hours: number): string {
  return `${hours.toFixed(2).replace('.', ',')}h`;
}

function computeDetailedNightShift(entry: string, exit: string): NightCalculation | null {
  if (!/^\d{1,2}:\d{2}$/.test(entry.trim()) || !/^\d{1,2}:\d{2}$/.test(exit.trim())) {
    return null;
  }
  const start = timeMinutes(entry);
  let end = timeMinutes(exit);
  const crossedMidnight = end <= start;
  if (crossedMidnight) end += 1440;

  const totalMinutes = end - start;
  const { nightMinutes, nightHours } = calcNightShiftClient(entry, exit);
  const dayMinutes = Math.max(0, totalMinutes - nightMinutes);
  const reducedNightMinutes = Math.round((nightMinutes / 52.5) * 60);
  const bonusMinutes = Math.max(0, reducedNightMinutes - nightMinutes);

  return {
    totalMinutes,
    dayMinutes,
    nightClockMinutes: nightMinutes,
    reducedNightHours: nightHours,
    reducedNightMinutes,
    bonusMinutes,
    crossedMidnight
  };
}

export function NightShiftPage() {
  const { state } = useApp();
  const toast = useToast();

  const [employeeId, setEmployeeId] = useState('');
  const [date, setDate] = useState(todayISO());
  const [entry, setEntry] = useState('22:00');
  const [exit, setExit] = useState('05:00');
  const [history, setHistory] = useState<SavedNightEntry[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    } catch {
      // ignore storage error
    }
  }, [history]);

  const activeEmployees = useMemo(
    () => state.employees.filter((e) => e.status === 'ativo'),
    [state.employees]
  );

  const result = useMemo(() => computeDetailedNightShift(entry, exit), [entry, exit]);

  const handleAddToList = () => {
    if (!result) {
      toast.error('Informe horários válidos de entrada e saída.');
      return;
    }
    const emp = state.employees.find((e) => e.id === employeeId);
    const item: SavedNightEntry = {
      id: `ns_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      employeeName: emp ? emp.name : 'Simulação manual',
      date: date || '',
      entry,
      exit,
      totalMinutes: result.totalMinutes,
      dayMinutes: result.dayMinutes,
      nightClockMinutes: result.nightClockMinutes,
      reducedNightHours: result.reducedNightHours,
      reducedNightMinutes: result.reducedNightMinutes,
      bonusMinutes: result.bonusMinutes
    };
    setHistory((prev) => [item, ...prev]);
    toast.success('Cálculo adicionado à lista.');
  };

  const handleRemoveItem = (id: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
  };

  const handleClearList = async () => {
    const ok = await toast.confirm({
      title: 'Limpar histórico de cálculos',
      description: 'Deseja remover todos os cálculos da lista salva nesta página?',
      confirmLabel: 'Limpar tudo',
      variant: 'danger'
    });
    if (!ok) return;
    setHistory([]);
    toast.success('Lista limpa.');
  };

  const handleExportCsv = () => {
    if (history.length === 0) {
      toast.error('Adicione pelo menos um cálculo à lista para exportar.');
      return;
    }
    exportCSV(
      `adicional-noturno-${todayISO()}.csv`,
      [
        'Colaborador',
        'Data',
        'Entrada',
        'Saída',
        'Jornada Total',
        'Horas Diurnas',
        'Horas Noturnas (Relógio 22h-05h)',
        'Minutos Noturnos (Relógio)',
        'Horas Noturnas Reduzidas (52m30s)',
        'Convertido (HHhMMm)',
        'Acréscimo da Redução'
      ],
      history.map((item) => [
        item.employeeName,
        item.date ? formatDateBR(item.date) : '—',
        item.entry,
        item.exit,
        formatMinutesHM(item.totalMinutes),
        formatMinutesHM(item.dayMinutes),
        formatMinutesHM(item.nightClockMinutes),
        item.nightClockMinutes,
        item.reducedNightHours.toFixed(2).replace('.', ','),
        formatMinutesHM(item.reducedNightMinutes),
        formatMinutesHM(item.bonusMinutes)
      ])
    );
  };

  const totals = useMemo(() => {
    return history.reduce(
      (acc, item) => ({
        totalMinutes: acc.totalMinutes + item.totalMinutes,
        nightClockMinutes: acc.nightClockMinutes + item.nightClockMinutes,
        reducedNightHours: Math.round((acc.reducedNightHours + item.reducedNightHours) * 100) / 100,
        reducedNightMinutes: acc.reducedNightMinutes + item.reducedNightMinutes
      }),
      { totalMinutes: 0, nightClockMinutes: 0, reducedNightHours: 0, reducedNightMinutes: 0 }
    );
  }, [history]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Calculadora de Adicional Noturno"
        description="Cálculo independente CLT (22h00 às 05h00) com hora noturna reduzida de 52 minutos e 30 segundos, sem vínculo com a escala."
        actions={
          <Button variant="secondary" size="sm" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5" />
            Exportar CSV
          </Button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Form Card */}
        <Panel
          className="lg:col-span-5"
          title={
            <span className="inline-flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#0b3b6e] dark:text-blue-400" />
              Informar Jornada Manual
            </span>
          }
          subtitle="Preencha os horários trabalhados para cálculo imediato."
          bodyClassName="p-4 space-y-4"
        >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <Field label="Colaborador (opcional)" className="sm:col-span-2">
                <Select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
                  <option value="">Cálculo avulso (sem vínculo)</option>
                  {activeEmployees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Data de referência (opcional)" className="sm:col-span-2">
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Field label="Horário de entrada *">
                <Input type="time" value={entry} onChange={(e) => setEntry(e.target.value)} required />
              </Field>
              <Field label="Horário de saída *">
                <Input type="time" value={exit} onChange={(e) => setExit(e.target.value)} required />
              </Field>
            </div>

            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-2">
                Atalhos rápidos de jornada
              </p>
              <div className="flex flex-wrap gap-1.5">
                {PRESETS.map((p) => {
                  const active = entry === p.entry && exit === p.exit;
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setEntry(p.entry);
                        setExit(p.exit);
                      }}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-[#0b3b6e] bg-[#0b3b6e] text-white dark:border-blue-500 dark:bg-blue-600'
                          : 'border-[var(--border-strong)] bg-[var(--bg-subtle)]/60 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2">
              <Button onClick={handleAddToList} className="w-full" disabled={!result}>
                <Plus className="h-4 w-4" />
                Adicionar cálculo à lista
              </Button>
            </div>
        </Panel>

        {/* Result Breakdown Card */}
        <Panel
          className="lg:col-span-7"
          title={
            <span className="inline-flex items-center gap-2">
              <Calculator className="h-4 w-4 text-[#0b3b6e] dark:text-blue-400" />
              Resultado Detalhado (CLT)
            </span>
          }
          subtitle="Conversão automática: 1 hora noturna = 52m30s (fator 60 / 52,5)"
          actions={
            result && (
              <Badge tone={result.nightClockMinutes > 0 ? 'purple' : 'neutral'}>
                <Moon className="h-3 w-3" />
                {result.nightClockMinutes > 0 ? 'Com adicional noturno' : 'Sem horário noturno'}
              </Badge>
            )
          }
          bodyClassName="p-4"
        >
            {!result ? (
              <EmptyState
                icon={Moon}
                title="Aguardando horários"
                description="Informe um horário válido de entrada e saída para visualizar o detalhamento."
              />
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 p-3.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Jornada total trabalhada
                    </span>
                    <div className="mt-1 flex items-baseline justify-between">
                      <strong className="font-mono-num text-2xl font-bold text-[var(--text-primary)]">
                        {formatMinutesHM(result.totalMinutes)}
                      </strong>
                      <span className="font-mono-num text-xs text-[var(--text-muted)]">
                        {result.totalMinutes} min ({formatDecimalHours(result.totalMinutes / 60)})
                      </span>
                    </div>
                    {result.crossedMidnight && (
                      <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                        Jornada com virada de dia ({entry} → {exit} +1d)
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 p-3.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Horas diurnas (05h às 22h)
                    </span>
                    <div className="mt-1 flex items-baseline justify-between">
                      <strong className="font-mono-num text-2xl font-bold text-[var(--text-primary)]">
                        {formatMinutesHM(result.dayMinutes)}
                      </strong>
                      <span className="font-mono-num text-xs text-[var(--text-muted)]">
                        {result.dayMinutes} min ({formatDecimalHours(result.dayMinutes / 60)})
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/70 dark:bg-indigo-950/30 p-3.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                      Horas noturnas no relógio (22h às 05h)
                    </span>
                    <div className="mt-1 flex items-baseline justify-between">
                      <strong className="font-mono-num text-2xl font-bold text-indigo-900 dark:text-indigo-200">
                        {formatMinutesHM(result.nightClockMinutes)}
                      </strong>
                      <span className="font-mono-num text-xs text-indigo-700 dark:text-indigo-300">
                        {result.nightClockMinutes} min
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border-2 border-[#0b3b6e]/30 dark:border-blue-500/40 bg-[#0b3b6e]/5 dark:bg-blue-950/40 p-3.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#0b3b6e] dark:text-blue-300 flex items-center gap-1">
                      <Sparkles className="h-3.5 w-3.5" />
                      Convertido pela hora reduzida (52m30s)
                    </span>
                    <div className="mt-1 flex items-baseline justify-between">
                      <strong className="font-mono-num text-2xl font-extrabold text-[#0b3b6e] dark:text-blue-300">
                        {formatDecimalHours(result.reducedNightHours)}
                      </strong>
                      <span className="font-mono-num text-xs font-semibold text-[#0b3b6e] dark:text-blue-300">
                        equiv. {formatMinutesHM(result.reducedNightMinutes)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--text-secondary)] space-y-1">
                  <div className="flex items-center justify-between">
                    <span>Fórmula aplicada:</span>
                    <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                      {result.nightClockMinutes} min ÷ 52,5 min = {result.reducedNightHours.toFixed(2)}h noturnas
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Acréscimo gerado pela hora noturna reduzida:</span>
                    <span className="font-mono-num font-semibold text-emerald-600 dark:text-emerald-400">
                      +{formatMinutesHM(result.bonusMinutes)} ({result.bonusMinutes} min extras fictos)
                    </span>
                  </div>
                </div>
              </div>
            )}
        </Panel>
      </div>

      {/* History List */}
      <Panel
        title={
          <span className="inline-flex items-center gap-2">
            <Moon className="h-4 w-4 text-[#0b3b6e] dark:text-blue-400" />
            Registros Calculados
          </span>
        }
        subtitle={
          history.length > 0
            ? `${history.length} cálculo(s) | Total relógio noturno: ${formatMinutesHM(
                totals.nightClockMinutes
              )} | Total reduzido (52m30s): ${formatDecimalHours(totals.reducedNightHours)}`
            : 'Adicione cálculos acima para comparar jornadas ou exportar em planilha.'
        }
        actions={
          history.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => void handleClearList()}>
              Limpar lista
            </Button>
          )
        }
      >
        {history.length === 0 ? (
          <EmptyState
            icon={Calculator}
            title="Nenhum cálculo adicionado à lista"
            description="Simule os horários acima e clique em 'Adicionar cálculo à lista' para manter um histórico de conferência."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="px-4 py-3">Colaborador</th>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Jornada</th>
                  <th className="px-4 py-3">Total Trab.</th>
                  <th className="px-4 py-3">Diurno</th>
                  <th className="px-4 py-3">Noturno Relógio</th>
                  <th className="px-4 py-3">Convertido (52m30s)</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {history.map((item) => (
                  <tr key={item.id} className="hover:bg-[var(--bg-subtle)]/50">
                    <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">
                      {item.employeeName}
                    </td>
                    <td className="px-4 py-3 font-mono-num">
                      {item.date ? formatDateBR(item.date) : '—'}
                    </td>
                    <td className="px-4 py-3 font-mono-num">
                      {item.entry} às {item.exit}
                    </td>
                    <td className="px-4 py-3 font-mono-num">{formatMinutesHM(item.totalMinutes)}</td>
                    <td className="px-4 py-3 font-mono-num">{formatMinutesHM(item.dayMinutes)}</td>
                    <td className="px-4 py-3 font-mono-num">
                      {formatMinutesHM(item.nightClockMinutes)} ({item.nightClockMinutes} min)
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="purple">
                        {formatDecimalHours(item.reducedNightHours)} (
                        {formatMinutesHM(item.reducedNightMinutes)})
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="danger" onClick={() => handleRemoveItem(item.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
