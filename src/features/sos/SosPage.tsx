import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  MapPin,
  Pencil,
  Phone,
  PhoneCall,
  Search,
  Siren,
  UserCheck
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useToast } from '../../context/ToastContext';
import { api, ApiError } from '../../lib/api';
import { exportCSV, getSectorName, maskPhone, todayISO } from '../../lib/formatters';
import type { Employee } from '../../types/rh';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Field, Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';

export function SosPage() {
  const { state, isOperational, motoristasSector, refreshState, setSaveStatus } = useApp();
  const toast = useToast();

  const [search, setSearch] = useState('');
  const [sectorFilter, setSectorFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'filled' | 'missing'>('all');
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [saving, setSaving] = useState(false);

  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactAddress, setContactAddress] = useState('');

  const baseEmployees = useMemo(() => {
    const list = state.employees.filter((e) => e.status === 'ativo');
    if (isOperational) {
      return list.filter((e) => e.sectorId === motoristasSector?.id);
    }
    return list;
  }, [state.employees, isOperational, motoristasSector]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseEmployees.filter((e) => {
      if (sectorFilter && e.sectorId !== sectorFilter) return false;
      const hasSos = Boolean(
        e.emergencyContactName?.trim() ||
          e.emergencyContactPhone?.trim() ||
          e.emergencyContactAddress?.trim()
      );
      if (statusFilter === 'filled' && !hasSos) return false;
      if (statusFilter === 'missing' && hasSos) return false;
      if (
        q &&
        !e.name.toLowerCase().includes(q) &&
        !(e.emergencyContactName || '').toLowerCase().includes(q) &&
        !(e.emergencyContactPhone || '').toLowerCase().includes(q) &&
        !(e.emergencyContactAddress || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [baseEmployees, sectorFilter, statusFilter, search]);

  const stats = useMemo(() => {
    const total = baseEmployees.length;
    const filled = baseEmployees.filter((e) => Boolean(e.emergencyContactPhone?.trim())).length;
    return {
      total,
      filled,
      missing: total - filled
    };
  }, [baseEmployees]);

  const openEditModal = (emp: Employee) => {
    const fallbackAddr =
      emp.addressFull ||
      [emp.street, emp.houseNumber, emp.neighborhood, emp.city].filter(Boolean).join(', ');
    setEditingEmployee(emp);
    setContactName(emp.emergencyContactName || '');
    setContactPhone(maskPhone(emp.emergencyContactPhone || ''));
    setContactAddress(emp.emergencyContactAddress || fallbackAddr || '');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmployee) return;
    if (!contactPhone.trim()) {
      toast.error('Informe o telefone de emergência.');
      return;
    }
    setSaving(true);
    setSaveStatus('saving');
    try {
      await api.updateEmployeeSos(editingEmployee.id, {
        emergencyContactName: contactName.trim(),
        emergencyContactPhone: maskPhone(contactPhone),
        emergencyContactAddress: contactAddress.trim()
      });
      await refreshState();
      setSaveStatus('saved');
      setEditingEmployee(null);
      toast.success(`Contato SOS de ${editingEmployee.name} atualizado.`);
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar contato de emergência.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    exportCSV(
      `contatos-sos-${todayISO()}.csv`,
      ['Colaborador', 'Função', 'Setor', 'Contato de Emergência', 'Telefone SOS', 'Endereço SOS', 'Telefone Pessoal'],
      filtered.map((e) => {
        const empAddr =
          e.addressFull ||
          [e.street, e.houseNumber, e.neighborhood, e.city].filter(Boolean).join(', ');
        return [
          e.name,
          e.role,
          getSectorName(state.sectors, e.sectorId),
          e.emergencyContactName || '',
          e.emergencyContactPhone || '',
          e.emergencyContactAddress || empAddr || '',
          e.phone || ''
        ];
      })
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="SOS — Contatos de Emergência"
        description="Acesso rápido aos contatos de emergência vinculados automaticamente às fichas cadastrais."
        actions={
          <Button variant="secondary" size="sm" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5" />
            Exportar CSV
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-[var(--shadow-xs)]">
          <span className="text-[11px] font-semibold text-[var(--text-muted)]">
            Colaboradores ativos
          </span>
          <strong className="font-mono-num block text-xl font-bold mt-1 text-[var(--text-primary)]">
            {stats.total}
          </strong>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-[var(--shadow-xs)]">
          <span className="text-[11px] font-semibold text-[var(--text-muted)] flex items-center gap-1.5">
            <UserCheck className="h-3.5 w-3.5 text-emerald-500" />
            Com telefone SOS
          </span>
          <strong className="font-mono-num block text-xl font-bold mt-1 text-emerald-600 dark:text-emerald-400">
            {stats.filled}
          </strong>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-[var(--shadow-xs)]">
          <span className="text-[11px] font-semibold text-[var(--text-muted)] flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
            Pendentes de cadastro
          </span>
          <strong className="font-mono-num block text-xl font-bold mt-1 text-amber-600 dark:text-amber-400">
            {stats.missing}
          </strong>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-xs)]">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-[var(--text-muted)] absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar colaborador, contato SOS, telefone ou endereço..."
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-9 pr-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#0b3b6e] focus:outline-none"
          />
        </div>
        {!isOperational && (
          <select
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
          >
            <option value="">Todos os setores</option>
            {state.sectors
              .filter((s) => !s.deleted)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        )}
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'filled' | 'missing')}
          className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
        >
          <option value="all">Todos os registros</option>
          <option value="filled">Com contato cadastrado</option>
          <option value="missing">Sem contato SOS</option>
        </select>
      </div>

      <Panel>
        {filtered.length === 0 ? (
          <EmptyState
            icon={Siren}
            title="Nenhum colaborador encontrado"
            description="Ajuste os filtros ou cadastre colaboradores na aba Colaboradores para gerenciar os contatos de emergência."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="px-4 py-3">Colaborador</th>
                  <th className="px-4 py-3">Setor</th>
                  <th className="px-4 py-3">Contato de Emergência</th>
                  <th className="px-4 py-3">Telefone SOS</th>
                  <th className="px-4 py-3">Endereço</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filtered.map((emp) => {
                  const empAddress =
                    emp.addressFull ||
                    [emp.street, emp.houseNumber, emp.neighborhood, emp.city]
                      .filter(Boolean)
                      .join(', ');
                  const displayAddress = emp.emergencyContactAddress || empAddress;
                  const cleanDigits = (emp.emergencyContactPhone || '').replace(/\D/g, '');
                  const hasPhone = Boolean(emp.emergencyContactPhone?.trim());

                  return (
                    <tr key={emp.id} className="hover:bg-[var(--bg-subtle)]/50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[var(--text-primary)]">{emp.name}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {emp.role || '—'}
                          {emp.phone ? ` • Tel. pessoal: ${emp.phone}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        {getSectorName(state.sectors, emp.sectorId)}
                      </td>
                      <td className="px-4 py-3">
                        {emp.emergencyContactName ? (
                          <span className="font-medium text-[var(--text-primary)]">
                            {emp.emergencyContactName}
                          </span>
                        ) : (
                          <Badge tone="warning">Não informado</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {hasPhone ? (
                          <a
                            href={`tel:${cleanDigits}`}
                            className="inline-flex items-center gap-1.5 font-mono-num font-semibold text-rose-600 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300"
                          >
                            <PhoneCall className="h-3.5 w-3.5" />
                            {emp.emergencyContactPhone}
                          </a>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                            <Phone className="h-3 w-3" />
                            Sem telefone SOS
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)] max-w-xs">
                        {displayAddress ? (
                          <div className="flex items-start gap-1.5">
                            <MapPin className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0 mt-0.5" />
                            <span>
                              {displayAddress}
                              {!emp.emergencyContactAddress && empAddress && (
                                <span className="ml-1 text-[10px] text-[var(--text-muted)]">
                                  (ficha)
                                </span>
                              )}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[var(--text-muted)]">Não informado</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant={hasPhone ? 'secondary' : 'primary'}
                          onClick={() => openEditModal(emp)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          {hasPhone ? 'Editar SOS' : 'Cadastrar SOS'}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Modal
        open={Boolean(editingEmployee)}
        onClose={() => setEditingEmployee(null)}
        title={`Contato SOS — ${editingEmployee?.name || ''}`}
        subtitle="Os dados salvos aqui são vinculados diretamente à ficha cadastral do colaborador."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditingEmployee(null)} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" form="sos-form" loading={saving}>
              Salvar contato SOS
            </Button>
          </>
        }
      >
        <form id="sos-form" onSubmit={handleSave} className="space-y-4">
          <Field label="Nome do contato de emergência">
            <Input
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Ex.: Maria Silva (Mãe / Esposa)"
            />
          </Field>
          <Field label="Telefone de emergência *">
            <Input
              value={contactPhone}
              maxLength={15}
              onChange={(e) => setContactPhone(maskPhone(e.target.value))}
              placeholder="(82) 99999-9999"
              required
            />
          </Field>
          <Field label="Endereço do contato / residência">
            <Input
              value={contactAddress}
              onChange={(e) => setContactAddress(e.target.value)}
              placeholder="Rua, número, bairro, cidade"
            />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
