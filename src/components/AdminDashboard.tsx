import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  Car,
  CheckCircle2,
  Download,
  FileText,
  Headset,
  KeyRound,
  LogOut,
  Menu,
  MessageSquareWarning,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sun,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  Wrench,
  X,
} from 'lucide-react';
import { fetchChatById } from '../services/chatsApi';
import {
  exportRowsToCsv,
  fetchAdminDashboardSnapshot,
  getComplaintChats,
  loadClientVehiclesForAdmin,
  updateComplaintByAdmin,
  updateUserByAdmin,
} from '../services/firebaseAdminService';
import {
  adminCreateAccount,
  adminSendPasswordReset,
  FirebaseUserProfile,
} from '../services/firebaseAuthService';
import {
  BRANCHES,
  formatCnpjInput,
  formatCpfInput,
} from '../services/storage';
import type {
  AuditLogEntry,
  ChatConversation,
  ChatMessage,
  ComplaintStatus,
  FirebaseRole,
  OrderRecord,
  Vehicle,
} from '../types/chat';

interface AdminDashboardProps {
  adminProfile: FirebaseUserProfile;
  onGoToAttendant: () => void;
  onLogout: () => void;
}

type AdminTab = 'reports' | 'attendants' | 'clients' | 'logs';
type LogsSubTab = 'complaints' | 'audit';
type ThemeMode = 'light' | 'dark';

const THEME_STORAGE_KEY = 'rotapecas_attendant_theme_v1';

const CATEGORY_LABELS: Record<string, string> = {
  orcamento: 'Orçamento',
  fechar_pedido: 'Fechar pedido',
  pedido: 'Pedido / Status',
  reclamacao: 'Reclamação',
  cancelamento: 'Cancelamento',
  informacoes: 'Dúvidas / Info',
  geral: 'Geral',
};

const ORIGIN_LABELS: Record<string, string> = {
  direto: 'Direto / Site',
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  facebook: 'Facebook',
};

const STATUS_LABELS: Record<string, string> = {
  bot: 'Bot / Pré-atendimento',
  aguardando: 'Na fila',
  em_atendimento: 'Em atendimento',
  aguardando_cliente: 'Aguardando cliente',
  aguardando_pagamento: 'Aguardando pagamento',
  aguardando_interno: 'Aguardando interno',
  resolvido: 'Resolvido',
  fechado: 'Fechado',
};

const COMPLAINT_STATUS_LABELS: Record<ComplaintStatus, string> = {
  aberta: 'Aberta',
  em_analise: 'Em análise',
  resolvida: 'Resolvida',
};

function formatCurrency(value: number): string {
  return (value || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  adminProfile,
  onGoToAttendant,
  onLogout,
}) => {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [activeTab, setActiveTab] = useState<AdminTab>('reports');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const [users, setUsers] = useState<FirebaseUserProfile[]>([]);
  const [chats, setChats] = useState<ChatConversation[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);

  // Report filters
  const [reportBranchFilter, setReportBranchFilter] = useState<string>('all');
  const [reportStatusFilter, setReportStatusFilter] = useState<string>('all');

  // Attendants tab state
  const [attendantSearch, setAttendantSearch] = useState('');
  const [attendantBranchFilter, setAttendantBranchFilter] = useState('all');
  const [staffModalMode, setStaffModalMode] = useState<
    'create' | 'edit' | null
  >(null);
  const [editingStaff, setEditingStaff] = useState<FirebaseUserProfile | null>(
    null
  );
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffBranch, setStaffBranch] = useState(BRANCHES[0]);
  const [staffRole, setStaffRole] = useState<FirebaseRole>('attendant');
  const [staffSaving, setStaffSaving] = useState(false);
  const [staffFormError, setStaffFormError] = useState('');

  // Clients tab state
  const [clientSearch, setClientSearch] = useState('');
  const [clientFilter, setClientFilter] = useState<
    'all' | 'b2c' | 'b2b' | 'billed' | 'inactive'
  >('all');
  const [clientModalMode, setClientModalMode] = useState<
    'create' | 'edit' | null
  >(null);
  const [editingClient, setEditingClient] =
    useState<FirebaseUserProfile | null>(null);
  const [clName, setClName] = useState('');
  const [clEmail, setClEmail] = useState('');
  const [clPassword, setClPassword] = useState('');
  const [clAccountType, setClAccountType] = useState<'b2c' | 'b2b'>('b2c');
  const [clDocument, setClDocument] = useState('');
  const [clPhone, setClPhone] = useState('');
  const [clCompanyName, setClCompanyName] = useState('');
  const [clCity, setClCity] = useState('São Paulo - SP');
  const [clAddress, setClAddress] = useState('');
  const [clBranch, setClBranch] = useState(BRANCHES[0]);
  const [clBilled, setClBilled] = useState(false);
  const [clAdminNotes, setClAdminNotes] = useState('');
  const [clSaving, setClSaving] = useState(false);
  const [clFormError, setClFormError] = useState('');

  // Client detail drawer
  const [inspectClient, setInspectClient] =
    useState<FirebaseUserProfile | null>(null);
  const [inspectVehicles, setInspectVehicles] = useState<Vehicle[]>([]);
  const [loadingVehicles, setLoadingVehicles] = useState(false);

  // Logs & Complaints tab state
  const [logsSubTab, setLogsSubTab] = useState<LogsSubTab>('complaints');
  const [complaintFilter, setComplaintFilter] = useState<
    'all' | ComplaintStatus
  >('all');
  const [selectedComplaintId, setSelectedComplaintId] = useState<string | null>(
    null
  );
  const [complaintMessages, setComplaintMessages] = useState<ChatMessage[]>([]);
  const [loadingComplaintMsgs, setLoadingComplaintMsgs] = useState(false);
  const [complaintStatusDraft, setComplaintStatusDraft] =
    useState<ComplaintStatus>('aberta');
  const [complaintNoteDraft, setComplaintNoteDraft] = useState('');
  const [savingComplaint, setSavingComplaint] = useState(false);

  const [logSearch, setLogSearch] = useState('');
  const [logCategoryFilter, setLogCategoryFilter] = useState<string>('all');
  const [logSeverityFilter, setLogSeverityFilter] = useState<string>('all');

  const isDark = theme === 'dark';

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3600);
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

  const loadSnapshot = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorBanner('');

    try {
      const snap = await fetchAdminDashboardSnapshot();
      setUsers(snap.users);
      setChats(snap.chats);
      setOrders(snap.orders);
      setLogs(snap.logs);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar os dados do Firebase.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshot(false);
  }, [loadSnapshot]);

  // Derived collections
  const staffUsers = useMemo(
    () => users.filter((u) => u.role === 'attendant' || u.role === 'admin'),
    [users]
  );

  const clientUsers = useMemo(
    () => users.filter((u) => u.role === 'client'),
    [users]
  );

  const filteredReportChats = useMemo(() => {
    return chats.filter((c) => {
      if (reportBranchFilter !== 'all' && c.branch !== reportBranchFilter) {
        return false;
      }
      if (reportStatusFilter !== 'all' && c.status !== reportStatusFilter) {
        return false;
      }
      return true;
    });
  }, [chats, reportBranchFilter, reportStatusFilter]);

  const filteredReportOrders = useMemo(() => {
    if (reportBranchFilter === 'all') return orders;
    const chatIds = new Set(
      chats
        .filter((c) => c.branch === reportBranchFilter)
        .map((c) => c.id)
    );
    return orders.filter((o) => chatIds.has(o.chatId));
  }, [orders, chats, reportBranchFilter]);

  const kpis = useMemo(() => {
    const total = filteredReportChats.length;
    const queue = filteredReportChats.filter(
      (c) => c.status === 'aguardando' || c.status === 'bot'
    ).length;
    const inProgress = filteredReportChats.filter(
      (c) =>
        c.status === 'em_atendimento' ||
        c.status === 'aguardando_cliente' ||
        c.status === 'aguardando_pagamento' ||
        c.status === 'aguardando_interno'
    ).length;
    const resolved = filteredReportChats.filter(
      (c) => c.status === 'resolvido' || c.status === 'fechado'
    ).length;
    const complaintsCount = filteredReportChats.filter(
      (c) =>
        c.category === 'reclamacao' ||
        c.category === 'cancelamento' ||
        Boolean(c.complaintStatus)
    ).length;
    const revenue = filteredReportOrders
      .filter((o) => o.stage !== 'cancelado')
      .reduce((acc, o) => acc + (o.amount || 0), 0);
    const conversionRate =
      total > 0 ? Math.round((filteredReportOrders.length / total) * 100) : 0;

    return {
      total,
      queue,
      inProgress,
      resolved,
      complaintsCount,
      revenue,
      ordersCount: filteredReportOrders.length,
      conversionRate,
    };
  }, [filteredReportChats, filteredReportOrders]);

  const categoryBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of filteredReportChats) {
      const key = c.category || 'duvida';
      counts[key] = (counts[key] || 0) + 1;
    }
    return Object.entries(counts)
      .map(([key, count]) => ({
        key,
        label: CATEGORY_LABELS[key] || key,
        count,
      }))
      .sort((a, b) => b.count - a.count);
  }, [filteredReportChats]);

  const originBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of filteredReportChats) {
      const key = c.origin || 'direto';
      counts[key] = (counts[key] || 0) + 1;
    }
    return Object.entries(counts)
      .map(([key, count]) => ({
        key,
        label: ORIGIN_LABELS[key] || key,
        count,
      }))
      .sort((a, b) => b.count - a.count);
  }, [filteredReportChats]);

  const branchBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of filteredReportChats) {
      const key = c.branch || BRANCHES[0];
      counts[key] = (counts[key] || 0) + 1;
    }
    return Object.entries(counts)
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);
  }, [filteredReportChats]);

  const attendantProductivity = useMemo(() => {
    const map = new Map<
      string,
      { name: string; active: number; resolved: number; total: number }
    >();
    for (const s of staffUsers) {
      map.set(s.name, { name: s.name, active: 0, resolved: 0, total: 0 });
    }
    for (const c of filteredReportChats) {
      const name = c.assignedAttendant || 'Sem atribuição';
      const entry = map.get(name) || {
        name,
        active: 0,
        resolved: 0,
        total: 0,
      };
      entry.total += 1;
      if (c.status === 'resolvido') entry.resolved += 1;
      else entry.active += 1;
      map.set(name, entry);
    }
    return Array.from(map.values())
      .filter((e) => e.total > 0 || staffUsers.some((s) => s.name === e.name))
      .sort((a, b) => b.total - a.total);
  }, [staffUsers, filteredReportChats]);

  const filteredStaff = useMemo(() => {
    const q = attendantSearch.trim().toLowerCase();
    return staffUsers.filter((s) => {
      if (attendantBranchFilter !== 'all' && s.branch !== attendantBranchFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.branch.toLowerCase().includes(q)
      );
    });
  }, [staffUsers, attendantSearch, attendantBranchFilter]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    return clientUsers.filter((c) => {
      if (clientFilter === 'b2c' && c.accountType === 'b2b') return false;
      if (clientFilter === 'b2b' && c.accountType !== 'b2b') return false;
      if (clientFilter === 'billed' && !c.billedOrdersEnabled) return false;
      if (clientFilter === 'inactive' && c.active) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        (c.companyName || '').toLowerCase().includes(q) ||
        (c.document || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q)
      );
    });
  }, [clientUsers, clientSearch, clientFilter]);

  const complaintsList = useMemo(
    () => getComplaintChats(chats, orders),
    [chats, orders]
  );

  const filteredComplaints = useMemo(() => {
    return complaintsList.filter((item) => {
      const status: ComplaintStatus =
        item.chat.complaintStatus ||
        (item.chat.status === 'resolvido' ? 'resolvida' : 'aberta');
      if (complaintFilter !== 'all' && status !== complaintFilter) return false;
      return true;
    });
  }, [complaintsList, complaintFilter]);

  const selectedComplaintItem = useMemo(
    () =>
      complaintsList.find((item) => item.chat.id === selectedComplaintId) ||
      null,
    [complaintsList, selectedComplaintId]
  );

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return logs.filter((l) => {
      if (logCategoryFilter !== 'all' && l.category !== logCategoryFilter) {
        return false;
      }
      if (logSeverityFilter !== 'all' && l.severity !== logSeverityFilter) {
        return false;
      }
      if (!q) return true;
      return (
        l.action.toLowerCase().includes(q) ||
        l.target.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q) ||
        l.actorName.toLowerCase().includes(q)
      );
    });
  }, [logs, logSearch, logCategoryFilter, logSeverityFilter]);

  // Open complaint drawer and load full messages
  const handleSelectComplaint = async (chatId: string) => {
    setSelectedComplaintId(chatId);
    const target = complaintsList.find((item) => item.chat.id === chatId);
    const currentStatus: ComplaintStatus =
      target?.chat.complaintStatus ||
      (target?.chat.status === 'resolvido' ? 'resolvida' : 'aberta');
    setComplaintStatusDraft(currentStatus);
    setComplaintNoteDraft(target?.chat.complaintAdminNote || '');
    setLoadingComplaintMsgs(true);
    try {
      const fullChat = await fetchChatById(chatId, true);
      setComplaintMessages(fullChat?.messages || []);
    } catch {
      setComplaintMessages([]);
    } finally {
      setLoadingComplaintMsgs(false);
    }
  };

  const handleSaveComplaintUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedComplaintId) return;
    setSavingComplaint(true);
    try {
      const updated = await updateComplaintByAdmin(
        selectedComplaintId,
        complaintStatusDraft,
        complaintNoteDraft,
        adminProfile.name
      );
      setChats((prev) =>
        prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c))
      );
      showToast('Reclamação atualizada e registrada no log de auditoria.');
      void loadSnapshot(true);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'Erro ao atualizar status da reclamação.'
      );
    } finally {
      setSavingComplaint(false);
    }
  };

  // Staff modal handlers
  const openCreateStaffModal = () => {
    setEditingStaff(null);
    setStaffName('');
    setStaffEmail('');
    setStaffPassword('');
    setStaffBranch(BRANCHES[0]);
    setStaffRole('attendant');
    setStaffFormError('');
    setStaffModalMode('create');
  };

  const openEditStaffModal = (staff: FirebaseUserProfile) => {
    setEditingStaff(staff);
    setStaffName(staff.name);
    setStaffEmail(staff.email);
    setStaffPassword('');
    setStaffBranch(staff.branch || BRANCHES[0]);
    setStaffRole(staff.role);
    setStaffFormError('');
    setStaffModalMode('edit');
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffFormError('');
    if (!staffName.trim()) {
      setStaffFormError('Informe o nome completo.');
      return;
    }

    setStaffSaving(true);
    try {
      if (staffModalMode === 'create') {
        if (!staffEmail.trim() || staffPassword.length < 6) {
          setStaffFormError(
            'Informe um e-mail válido e senha com no mínimo 6 caracteres.'
          );
          setStaffSaving(false);
          return;
        }
        const created = await adminCreateAccount({
          email: staffEmail.trim(),
          password: staffPassword,
          name: staffName.trim(),
          role: staffRole,
          branch: staffBranch,
          adminName: adminProfile.name,
        });
        setUsers((prev) => [created, ...prev]);
        setStaffModalMode(null);
        showToast(
          `Conta criada no Firebase Auth para ${created.name} (${created.email}).`
        );
        void loadSnapshot(true);
      } else if (editingStaff) {
        await updateUserByAdmin(
          editingStaff.uid,
          {
            name: staffName.trim(),
            branch: staffBranch,
            role: staffRole,
          },
          adminProfile.name
        );
        setUsers((prev) =>
          prev.map((u) =>
            u.uid === editingStaff.uid
              ? {
                  ...u,
                  name: staffName.trim(),
                  branch: staffBranch,
                  role: staffRole,
                }
              : u
          )
        );
        setStaffModalMode(null);
        showToast(`Dados de ${staffName.trim()} atualizados.`);
      }
    } catch (err) {
      setStaffFormError(
        err instanceof Error ? err.message : 'Falha ao salvar conta.'
      );
    } finally {
      setStaffSaving(false);
    }
  };

  const handleToggleUserActive = async (target: FirebaseUserProfile) => {
    if (target.uid === adminProfile.uid) {
      showToast('Você não pode desativar sua própria conta de administrador.');
      return;
    }
    const nextActive = !target.active;
    try {
      await updateUserByAdmin(
        target.uid,
        {
          active: nextActive,
          role: target.role,
          email: target.email,
          name: target.name,
        },
        adminProfile.name
      );
      setUsers((prev) =>
        prev.map((u) =>
          u.uid === target.uid ? { ...u, active: nextActive } : u
        )
      );
      showToast(
        nextActive
          ? `${target.name} reativado com sucesso.`
          : `${target.name} bloqueado imediatamente.`
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Erro ao alterar status da conta.'
      );
    }
  };

  const handleSendPasswordReset = async (target: FirebaseUserProfile) => {
    if (!target.email) {
      showToast('Usuário sem e-mail cadastrado.');
      return;
    }
    try {
      await adminSendPasswordReset(target.email, adminProfile.name);
      showToast(`E-mail de redefinição enviado para ${target.email}.`);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'Erro ao disparar e-mail de redefinição.'
      );
    }
  };

  // Client modal handlers
  const openCreateClientModal = () => {
    setEditingClient(null);
    setClName('');
    setClEmail('');
    setClPassword('');
    setClAccountType('b2c');
    setClDocument('');
    setClPhone('');
    setClCompanyName('');
    setClCity('São Paulo - SP');
    setClAddress('');
    setClBranch(BRANCHES[0]);
    setClBilled(false);
    setClAdminNotes('');
    setClFormError('');
    setClientModalMode('create');
  };

  const openEditClientModal = (client: FirebaseUserProfile) => {
    setEditingClient(client);
    setClName(client.name);
    setClEmail(client.email);
    setClPassword('');
    setClAccountType(client.accountType === 'b2b' ? 'b2b' : 'b2c');
    setClDocument(client.document || '');
    setClPhone(client.phone || '');
    setClCompanyName(client.companyName || '');
    setClCity(client.city || 'São Paulo - SP');
    setClAddress(client.address || '');
    setClBranch(client.branch || BRANCHES[0]);
    setClBilled(Boolean(client.billedOrdersEnabled));
    setClAdminNotes(client.adminNotes || '');
    setClFormError('');
    setClientModalMode('edit');
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setClFormError('');
    if (!clName.trim()) {
      setClFormError('Informe o nome do cliente.');
      return;
    }
    setClSaving(true);
    try {
      if (clientModalMode === 'create') {
        if (!clEmail.trim() || clPassword.length < 6) {
          setClFormError(
            'Informe um e-mail válido e senha inicial com mínimo 6 caracteres.'
          );
          setClSaving(false);
          return;
        }
        const created = await adminCreateAccount({
          email: clEmail.trim(),
          password: clPassword,
          name: clName.trim(),
          role: 'client',
          branch: clBranch,
          accountType: clAccountType,
          phone: clPhone.trim(),
          document: clDocument.trim(),
          companyName: clAccountType === 'b2b' ? clCompanyName.trim() : undefined,
          city: clCity.trim(),
          address: clAddress.trim(),
          billedOrdersEnabled: clAccountType === 'b2b' ? clBilled : false,
          adminName: adminProfile.name,
        });
        setUsers((prev) => [created, ...prev]);
        setClientModalMode(null);
        showToast(`Cliente ${created.name} cadastrado com sucesso.`);
      } else if (editingClient) {
        await updateUserByAdmin(
          editingClient.uid,
          {
            name: clName.trim(),
            accountType: clAccountType,
            document: clDocument.trim(),
            documentType: clAccountType === 'b2b' ? 'cnpj' : 'cpf',
            phone: clPhone.trim(),
            companyName: clAccountType === 'b2b' ? clCompanyName.trim() : '',
            city: clCity.trim(),
            address: clAddress.trim(),
            branch: clBranch,
            billedOrdersEnabled: clAccountType === 'b2b' ? clBilled : false,
            adminNotes: clAdminNotes.trim(),
          },
          adminProfile.name
        );
        setUsers((prev) =>
          prev.map((u) =>
            u.uid === editingClient.uid
              ? {
                  ...u,
                  name: clName.trim(),
                  accountType: clAccountType,
                  document: clDocument.trim(),
                  documentType: clAccountType === 'b2b' ? 'cnpj' : 'cpf',
                  phone: clPhone.trim(),
                  companyName:
                    clAccountType === 'b2b' ? clCompanyName.trim() : '',
                  city: clCity.trim(),
                  address: clAddress.trim(),
                  branch: clBranch,
                  billedOrdersEnabled:
                    clAccountType === 'b2b' ? clBilled : false,
                  adminNotes: clAdminNotes.trim(),
                }
              : u
          )
        );
        setClientModalMode(null);
        showToast(`Cadastro de ${clName.trim()} atualizado.`);
      }
    } catch (err) {
      setClFormError(
        err instanceof Error ? err.message : 'Erro ao salvar cliente.'
      );
    } finally {
      setClSaving(false);
    }
  };

  const handleToggleClientBilled = async (client: FirebaseUserProfile) => {
    const nextBilled = !client.billedOrdersEnabled;
    try {
      await updateUserByAdmin(
        client.uid,
        {
          billedOrdersEnabled: nextBilled,
          accountType: 'b2b',
          email: client.email,
          name: client.name,
        },
        adminProfile.name
      );
      setUsers((prev) =>
        prev.map((u) =>
          u.uid === client.uid
            ? { ...u, billedOrdersEnabled: nextBilled, accountType: 'b2b' }
            : u
        )
      );
      showToast(
        nextBilled
          ? `Faturamento B2B liberado para ${client.companyName || client.name}.`
          : `Faturamento B2B revogado para ${client.companyName || client.name}.`
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Falha ao atualizar faturamento.'
      );
    }
  };

  const handleInspectClient = async (client: FirebaseUserProfile) => {
    setInspectClient(client);
    setLoadingVehicles(true);
    try {
      const vehicles = await loadClientVehiclesForAdmin(client.uid);
      setInspectVehicles(vehicles);
    } catch {
      setInspectVehicles([]);
    } finally {
      setLoadingVehicles(false);
    }
  };

  const handleExportReportsCsv = () => {
    exportRowsToCsv(
      `rotapecas_relatorio_atendimentos_${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'ID',
        'Cliente',
        'Documento',
        'Filial',
        'Categoria',
        'Origem',
        'Status',
        'Atendente',
        'Pedido',
        'Atualizado em',
      ],
      filteredReportChats.map((c) => [
        c.id,
        c.customerName || c.title,
        c.customerDocument || '',
        c.branch,
        CATEGORY_LABELS[c.category] || c.category,
        ORIGIN_LABELS[c.origin || 'direto'] || c.origin || 'direto',
        STATUS_LABELS[c.status] || c.status,
        c.assignedAttendant || 'Sem atribuição',
        c.orderCode || '',
        formatDateTime(c.updatedAt),
      ])
    );
    showToast('Relatório CSV exportado.');
  };

  const handleExportLogsCsv = () => {
    exportRowsToCsv(
      `rotapecas_logs_auditoria_${new Date().toISOString().slice(0, 10)}.csv`,
      ['Data/Hora', 'Categoria', 'Severidade', 'Responsável', 'Ação', 'Alvo', 'Detalhes'],
      filteredLogs.map((l) => [
        formatDateTime(l.createdAt),
        l.category,
        l.severity,
        l.actorName,
        l.action,
        l.target,
        l.details,
      ])
    );
    showToast('Logs de auditoria exportados em CSV.');
  };

  // Surface tokens (Light & Dark parity)
  const bgApp = isDark ? 'bg-[#0B1120] text-slate-100' : 'bg-[#F8FAFC] text-slate-900';
  const bgSurface = isDark
    ? 'bg-slate-900 border-slate-800'
    : 'bg-white border-slate-200';
  const bgSubtle = isDark ? 'bg-slate-950/70' : 'bg-slate-50';
  const textMuted = isDark ? 'text-slate-400' : 'text-slate-500';
  const borderHairline = isDark ? 'border-slate-800' : 'border-slate-200';
  const inputCls = isDark
    ? 'bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:border-amber-400'
    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-slate-900';

  const openComplaintsCount = useMemo(
    () =>
      complaintsList.filter(
        (i) =>
          (i.chat.complaintStatus ||
            (i.chat.status === 'resolvido' ? 'resolvida' : 'aberta')) !==
          'resolvida'
      ).length,
    [complaintsList]
  );

  const navItems: Array<{
    id: AdminTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'reports', label: 'Dashboard & Relatórios', icon: BarChart3 },
    {
      id: 'attendants',
      label: 'Atendentes',
      icon: Headset,
      count: staffUsers.length,
    },
    {
      id: 'clients',
      label: 'Clientes',
      icon: Users,
      count: clientUsers.length,
    },
    {
      id: 'logs',
      label: 'Logs & Reclamações',
      icon: MessageSquareWarning,
      count: openComplaintsCount,
    },
  ];

  const activeTabTitle =
    navItems.find((n) => n.id === activeTab)?.label || 'Administração';

  return (
    <div className={`min-h-dvh flex ${bgApp}`}>
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Fixed Sidebar (256px) */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 shrink-0 border-r ${borderHairline} ${
          isDark ? 'bg-slate-950' : 'bg-white'
        } flex flex-col transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div
          className={`h-14 px-4 border-b ${borderHairline} flex items-center justify-between gap-2`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
              <Wrench className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold tracking-tight truncate">
                RotaPeças Admin
              </div>
              <div className={`text-[11px] font-mono truncate ${textMuted}`}>
                /admin · Firebase
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-200 cursor-pointer"
            aria-label="Fechar menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full h-10 px-3 rounded-lg text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  active
                    ? isDark
                      ? 'bg-amber-400/15 text-amber-300 border border-amber-400/30'
                      : 'bg-slate-900 text-white'
                    : isDark
                    ? 'text-slate-300 hover:bg-slate-900 border border-transparent'
                    : 'text-slate-700 hover:bg-slate-100 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active
                        ? isDark
                          ? 'text-amber-300'
                          : 'text-slate-200'
                        : textMuted
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className={`p-3 border-t ${borderHairline} space-y-2`}>
          <div className={`px-2.5 py-2 rounded-lg ${bgSubtle}`}>
            <div className="text-xs font-semibold truncate">
              {adminProfile.name}
            </div>
            <div className={`text-[11px] truncate ${textMuted}`}>
              {adminProfile.email}
            </div>
          </div>

          <button
            type="button"
            onClick={onGoToAttendant}
            className={`w-full h-9 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              isDark
                ? 'border-slate-700 text-slate-200 hover:bg-slate-900'
                : 'border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Headset className="w-3.5 h-3.5" />
            <span>Abrir /atendimento</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (Single Line) */}
        <header
          className={`h-14 px-4 sm:px-6 border-b ${borderHairline} ${
            isDark ? 'bg-slate-950/80' : 'bg-white'
          } flex items-center justify-between gap-3 sticky top-0 z-30`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-transparent hover:border-slate-500/30 cursor-pointer"
              aria-label="Abrir navegação"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className={`hidden sm:inline ${textMuted}`}>Admin</span>
              <span className={`hidden sm:inline ${textMuted}`}>/</span>
              <h1 className="font-display font-bold truncate">
                {activeTabTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadSnapshot(true)}
              disabled={refreshing}
              className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                isDark
                  ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
              title="Recarregar dados do Firestore"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">Atualizar</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Alternar tema claro/escuro"
              className={`h-9 w-9 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer ${
                isDark
                  ? 'border-slate-700 text-amber-300 hover:bg-slate-800'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {isDark ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={onLogout}
              className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                isDark
                  ? 'border-slate-700 text-rose-300 hover:bg-rose-950/50'
                  : 'border-slate-200 text-rose-700 hover:bg-rose-50'
              }`}
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          {errorBanner && (
            <div className="p-3.5 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs font-medium text-rose-500 flex items-center justify-between gap-3">
              <span>{errorBanner}</span>
              <button
                type="button"
                onClick={() => setErrorBanner('')}
                className="p-1 hover:opacity-80 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className={`h-24 rounded-xl border ${bgSurface} animate-pulse`}
                />
              ))}
            </div>
          ) : (
            <>
              {/* ==================== TAB 1: REPORTS ==================== */}
              {activeTab === 'reports' && (
                <div className="space-y-6">
                  {/* Filter Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <select
                        aria-label="Filtrar por filial"
                        value={reportBranchFilter}
                        onChange={(e) => setReportBranchFilter(e.target.value)}
                        className={`h-9 px-3 rounded-lg border text-xs font-medium ${inputCls}`}
                      >
                        <option value="all">Todas as filiais</option>
                        {BRANCHES.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Filtrar por status"
                        value={reportStatusFilter}
                        onChange={(e) => setReportStatusFilter(e.target.value)}
                        className={`h-9 px-3 rounded-lg border text-xs font-medium ${inputCls}`}
                      >
                        <option value="all">Todos os status</option>
                        <option value="aguardando">Na fila</option>
                        <option value="bot">Bot / Pré-atendimento</option>
                        <option value="em_atendimento">Em atendimento</option>
                        <option value="aguardando_cliente">
                          Aguardando cliente
                        </option>
                        <option value="resolvido">Resolvido</option>
                        <option value="fechado">Fechado</option>
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={handleExportReportsCsv}
                      className={`h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                        isDark
                          ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                          : 'bg-slate-900 hover:bg-slate-800 text-white'
                      }`}
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Exportar CSV</span>
                    </button>
                  </div>

                  {/* KPI Grid */}
                  <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
                    {[
                      {
                        label: 'Atendimentos',
                        value: String(kpis.total),
                        sub: `${kpis.queue} na fila`,
                      },
                      {
                        label: 'Em andamento',
                        value: String(kpis.inProgress),
                        sub: 'Ativos agora',
                      },
                      {
                        label: 'Resolvidos',
                        value: String(kpis.resolved),
                        sub:
                          kpis.total > 0
                            ? `${Math.round((kpis.resolved / kpis.total) * 100)}% do total`
                            : '0%',
                      },
                      {
                        label: 'Conversão',
                        value: `${kpis.conversionRate}%`,
                        sub: `${kpis.ordersCount} pedidos`,
                      },
                      {
                        label: 'Receita pedidos',
                        value: formatCurrency(kpis.revenue),
                        sub: 'Pedidos válidos',
                      },
                      {
                        label: 'Reclamações',
                        value: String(kpis.complaintsCount),
                        sub: `${openComplaintsCount} em aberto`,
                      },
                    ].map((card) => (
                      <div
                        key={card.label}
                        className={`p-4 rounded-xl border ${bgSurface}`}
                      >
                        <div className={`text-[11px] font-medium ${textMuted}`}>
                          {card.label}
                        </div>
                        <div className="font-display text-xl font-bold tabular-nums mt-1 truncate">
                          {card.value}
                        </div>
                        <div className={`text-[11px] mt-1 ${textMuted}`}>
                          {card.sub}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Breakdown Charts */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    {/* Categories */}
                    <div className={`p-4 rounded-xl border ${bgSurface}`}>
                      <h2 className="font-display text-sm font-bold mb-3">
                        Atendimentos por categoria
                      </h2>
                      {categoryBreakdown.length === 0 ? (
                        <p className={`text-xs ${textMuted}`}>
                          Nenhum atendimento registrado ainda.
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {categoryBreakdown.map((row) => {
                            const pct =
                              kpis.total > 0
                                ? Math.round((row.count / kpis.total) * 100)
                                : 0;
                            return (
                              <div key={row.key} className="space-y-1">
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-medium">
                                    {row.label}
                                  </span>
                                  <span className="font-mono tabular-nums text-[11px]">
                                    {row.count} · {pct}%
                                  </span>
                                </div>
                                <div
                                  className={`h-1.5 rounded-full overflow-hidden ${
                                    isDark ? 'bg-slate-800' : 'bg-slate-100'
                                  }`}
                                >
                                  <div
                                    className="h-full bg-amber-500 rounded-full"
                                    style={{ width: `${Math.max(pct, 4)}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Origins */}
                    <div className={`p-4 rounded-xl border ${bgSurface}`}>
                      <h2 className="font-display text-sm font-bold mb-3">
                        Canais de entrada
                      </h2>
                      {originBreakdown.length === 0 ? (
                        <p className={`text-xs ${textMuted}`}>
                          Sem dados de origem disponíveis.
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {originBreakdown.map((row) => {
                            const pct =
                              kpis.total > 0
                                ? Math.round((row.count / kpis.total) * 100)
                                : 0;
                            return (
                              <div key={row.key} className="space-y-1">
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-medium">
                                    {row.label}
                                  </span>
                                  <span className="font-mono tabular-nums text-[11px]">
                                    {row.count} · {pct}%
                                  </span>
                                </div>
                                <div
                                  className={`h-1.5 rounded-full overflow-hidden ${
                                    isDark ? 'bg-slate-800' : 'bg-slate-100'
                                  }`}
                                >
                                  <div
                                    className="h-full bg-emerald-500 rounded-full"
                                    style={{ width: `${Math.max(pct, 4)}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Branches */}
                    <div className={`p-4 rounded-xl border ${bgSurface}`}>
                      <h2 className="font-display text-sm font-bold mb-3">
                        Volume por filial
                      </h2>
                      {branchBreakdown.length === 0 ? (
                        <p className={`text-xs ${textMuted}`}>
                          Sem atendimentos por filial.
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {branchBreakdown.map((row) => {
                            const pct =
                              kpis.total > 0
                                ? Math.round((row.count / kpis.total) * 100)
                                : 0;
                            return (
                              <div key={row.label} className="space-y-1">
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-medium truncate pr-2">
                                    {row.label}
                                  </span>
                                  <span className="font-mono tabular-nums text-[11px] shrink-0">
                                    {row.count} · {pct}%
                                  </span>
                                </div>
                                <div
                                  className={`h-1.5 rounded-full overflow-hidden ${
                                    isDark ? 'bg-slate-800' : 'bg-slate-100'
                                  }`}
                                >
                                  <div
                                    className="h-full bg-sky-500 rounded-full"
                                    style={{ width: `${Math.max(pct, 4)}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Productivity & Recent Orders */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div
                      className={`rounded-xl border overflow-hidden ${bgSurface}`}
                    >
                      <div
                        className={`px-4 py-3 border-b ${borderHairline} flex items-center justify-between`}
                      >
                        <h2 className="font-display text-sm font-bold">
                          Produtividade por atendente
                        </h2>
                        <span className={`text-xs ${textMuted}`}>
                          {attendantProductivity.length} registros
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead
                            className={`border-b ${borderHairline} ${bgSubtle} ${textMuted}`}
                          >
                            <tr>
                              <th className="py-2.5 px-4 font-semibold">
                                Atendente
                              </th>
                              <th className="py-2.5 px-3 font-semibold text-right">
                                Ativos
                              </th>
                              <th className="py-2.5 px-3 font-semibold text-right">
                                Resolvidos
                              </th>
                              <th className="py-2.5 px-4 font-semibold text-right">
                                Total
                              </th>
                            </tr>
                          </thead>
                          <tbody className={`divide-y ${borderHairline}`}>
                            {attendantProductivity.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={4}
                                  className={`py-6 text-center ${textMuted}`}
                                >
                                  Nenhum dado disponível.
                                </td>
                              </tr>
                            ) : (
                              attendantProductivity.map((row) => (
                                <tr key={row.name}>
                                  <td className="py-2.5 px-4 font-medium">
                                    {row.name}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                    {row.active}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                    {row.resolved}
                                  </td>
                                  <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums">
                                    {row.total}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div
                      className={`rounded-xl border overflow-hidden ${bgSurface}`}
                    >
                      <div
                        className={`px-4 py-3 border-b ${borderHairline} flex items-center justify-between`}
                      >
                        <h2 className="font-display text-sm font-bold">
                          Pedidos recentes
                        </h2>
                        <span className={`text-xs ${textMuted}`}>
                          {filteredReportOrders.length} no filtro
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead
                            className={`border-b ${borderHairline} ${bgSubtle} ${textMuted}`}
                          >
                            <tr>
                              <th className="py-2.5 px-4 font-semibold">
                                Código
                              </th>
                              <th className="py-2.5 px-3 font-semibold">
                                Cliente
                              </th>
                              <th className="py-2.5 px-3 font-semibold text-right">
                                Valor
                              </th>
                              <th className="py-2.5 px-4 font-semibold">
                                Etapa
                              </th>
                            </tr>
                          </thead>
                          <tbody className={`divide-y ${borderHairline}`}>
                            {filteredReportOrders.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={4}
                                  className={`py-6 text-center ${textMuted}`}
                                >
                                  Nenhum pedido registrado ainda.
                                </td>
                              </tr>
                            ) : (
                              filteredReportOrders.slice(0, 8).map((order) => (
                                <tr key={order.orderCode}>
                                  <td className="py-2.5 px-4 font-mono font-semibold">
                                    {order.orderCode}
                                  </td>
                                  <td className="py-2.5 px-3 truncate max-w-[150px]">
                                    {order.customerName}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                    {formatCurrency(order.amount)}
                                  </td>
                                  <td className="py-2.5 px-4 text-[11px]">
                                    {order.stage}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== TAB 2: ATTENDANTS ==================== */}
              {activeTab === 'attendants' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
                      <div className="relative flex-1 max-w-sm">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={attendantSearch}
                          onChange={(e) => setAttendantSearch(e.target.value)}
                          placeholder="Buscar por nome, e-mail ou filial..."
                          className={`w-full h-9 pl-9 pr-3 rounded-lg border text-xs ${inputCls}`}
                        />
                      </div>

                      <select
                        value={attendantBranchFilter}
                        onChange={(e) =>
                          setAttendantBranchFilter(e.target.value)
                        }
                        className={`h-9 px-3 rounded-lg border text-xs ${inputCls}`}
                      >
                        <option value="all">Todas as filiais</option>
                        {BRANCHES.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={openCreateStaffModal}
                      className={`h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        isDark
                          ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                          : 'bg-slate-900 hover:bg-slate-800 text-white'
                      }`}
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Novo atendente</span>
                    </button>
                  </div>

                  <div
                    className={`rounded-xl border overflow-hidden ${bgSurface}`}
                  >
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead
                          className={`border-b ${borderHairline} ${bgSubtle} ${textMuted}`}
                        >
                          <tr>
                            <th className="py-3 px-4 font-semibold">
                              Colaborador
                            </th>
                            <th className="py-3 px-3 font-semibold">Filial</th>
                            <th className="py-3 px-3 font-semibold">Papel</th>
                            <th className="py-3 px-3 font-semibold">Status</th>
                            <th className="py-3 px-3 font-semibold text-right">
                              Chats
                            </th>
                            <th className="py-3 px-4 font-semibold text-right">
                              Ações
                            </th>
                          </tr>
                        </thead>
                        <tbody className={`divide-y ${borderHairline}`}>
                          {filteredStaff.length === 0 ? (
                            <tr>
                              <td
                                colSpan={6}
                                className={`py-8 text-center ${textMuted}`}
                              >
                                Nenhum atendente encontrado. Clique em &quot;Novo
                                atendente&quot; para cadastrar o primeiro acesso.
                              </td>
                            </tr>
                          ) : (
                            filteredStaff.map((staff) => {
                              const chatCount = chats.filter(
                                (c) => c.assignedAttendant === staff.name
                              ).length;
                              return (
                                <tr key={staff.uid}>
                                  <td className="py-3 px-4">
                                    <div className="font-semibold">
                                      {staff.name}
                                    </div>
                                    <div
                                      className={`text-[11px] font-mono ${textMuted}`}
                                    >
                                      {staff.email || '—'}
                                    </div>
                                  </td>
                                  <td className="py-3 px-3">{staff.branch}</td>
                                  <td className="py-3 px-3">
                                    {staff.role === 'admin'
                                      ? 'Administrador'
                                      : 'Atendente'}
                                  </td>
                                  <td className="py-3 px-3">
                                    <span className="inline-flex items-center gap-1.5 font-medium">
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full ${
                                          staff.active
                                            ? 'bg-emerald-500'
                                            : 'bg-rose-500'
                                        }`}
                                      />
                                      {staff.active ? 'Ativo' : 'Desativado'}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono tabular-nums">
                                    {chatCount}
                                  </td>
                                  <td className="py-3 px-4">
                                    <div className="flex items-center justify-end gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          openEditStaffModal(staff)
                                        }
                                        className={`p-1.5 rounded-lg border cursor-pointer ${
                                          isDark
                                            ? 'border-slate-700 hover:bg-slate-800'
                                            : 'border-slate-200 hover:bg-slate-100'
                                        }`}
                                        title="Editar colaborador"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleSendPasswordReset(staff)
                                        }
                                        className={`p-1.5 rounded-lg border cursor-pointer ${
                                          isDark
                                            ? 'border-slate-700 hover:bg-slate-800'
                                            : 'border-slate-200 hover:bg-slate-100'
                                        }`}
                                        title="Enviar e-mail de redefinição de senha"
                                      >
                                        <KeyRound className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={
                                          staff.uid === adminProfile.uid
                                        }
                                        onClick={() =>
                                          void handleToggleUserActive(staff)
                                        }
                                        className={`p-1.5 rounded-lg border disabled:opacity-40 cursor-pointer ${
                                          staff.active
                                            ? isDark
                                              ? 'border-slate-700 text-rose-400 hover:bg-rose-950/40'
                                              : 'border-slate-200 text-rose-600 hover:bg-rose-50'
                                            : isDark
                                            ? 'border-slate-700 text-emerald-400 hover:bg-emerald-950/40'
                                            : 'border-slate-200 text-emerald-700 hover:bg-emerald-50'
                                        }`}
                                        title={
                                          staff.active
                                            ? 'Desativar acesso'
                                            : 'Reativar acesso'
                                        }
                                      >
                                        {staff.active ? (
                                          <UserX className="w-3.5 h-3.5" />
                                        ) : (
                                          <UserCheck className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== TAB 3: CLIENTS ==================== */}
              {activeTab === 'clients' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                      <div className="relative flex-1 max-w-sm">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={clientSearch}
                          onChange={(e) => setClientSearch(e.target.value)}
                          placeholder="Buscar nome, empresa, CPF/CNPJ, telefone..."
                          className={`w-full h-9 pl-9 pr-3 rounded-lg border text-xs ${inputCls}`}
                        />
                      </div>

                      <div
                        className={`inline-flex rounded-lg border p-0.5 ${borderHairline} ${bgSubtle}`}
                      >
                        {(
                          [
                            ['all', 'Todos'],
                            ['b2c', 'CPF'],
                            ['b2b', 'B2B'],
                            ['billed', 'Faturado'],
                            ['inactive', 'Bloqueados'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setClientFilter(key)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                              clientFilter === key
                                ? isDark
                                  ? 'bg-slate-800 text-white'
                                  : 'bg-white text-slate-900 shadow-2xs'
                                : textMuted
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={openCreateClientModal}
                      className={`h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        isDark
                          ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                          : 'bg-slate-900 hover:bg-slate-800 text-white'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Novo cliente</span>
                    </button>
                  </div>

                  <div
                    className={`rounded-xl border overflow-hidden ${bgSurface}`}
                  >
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead
                          className={`border-b ${borderHairline} ${bgSubtle} ${textMuted}`}
                        >
                          <tr>
                            <th className="py-3 px-4 font-semibold">
                              Cliente / Empresa
                            </th>
                            <th className="py-3 px-3 font-semibold">
                              Documento · Contato
                            </th>
                            <th className="py-3 px-3 font-semibold">Filial</th>
                            <th className="py-3 px-3 font-semibold">
                              Faturado B2B
                            </th>
                            <th className="py-3 px-3 font-semibold">Status</th>
                            <th className="py-3 px-4 font-semibold text-right">
                              Ações
                            </th>
                          </tr>
                        </thead>
                        <tbody className={`divide-y ${borderHairline}`}>
                          {filteredClients.length === 0 ? (
                            <tr>
                              <td
                                colSpan={6}
                                className={`py-8 text-center ${textMuted}`}
                              >
                                Nenhum cliente encontrado neste filtro.
                              </td>
                            </tr>
                          ) : (
                            filteredClients.map((client) => (
                              <tr key={client.uid}>
                                <td className="py-3 px-4">
                                  <div className="font-semibold">
                                    {client.companyName || client.name}
                                  </div>
                                  <div className={`text-[11px] ${textMuted}`}>
                                    {client.accountType === 'b2b'
                                      ? `B2B · ${client.name}`
                                      : 'CPF · Pessoa Física'}{' '}
                                    · {client.email}
                                  </div>
                                </td>
                                <td className="py-3 px-3 font-mono text-[11px]">
                                  <div>{client.document || 'Sem doc.'}</div>
                                  <div className={textMuted}>
                                    {client.phone || 'Sem telefone'}
                                  </div>
                                </td>
                                <td className="py-3 px-3">{client.branch}</td>
                                <td className="py-3 px-3">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleToggleClientBilled(client)
                                    }
                                    className={`text-[11px] font-semibold underline-offset-2 hover:underline cursor-pointer ${
                                      client.billedOrdersEnabled
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : textMuted
                                    }`}
                                  >
                                    {client.billedOrdersEnabled
                                      ? 'Habilitado'
                                      : 'Desabilitado'}
                                  </button>
                                </td>
                                <td className="py-3 px-3">
                                  <span className="inline-flex items-center gap-1.5 font-medium">
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full ${
                                        client.active
                                          ? 'bg-emerald-500'
                                          : 'bg-rose-500'
                                      }`}
                                    />
                                    {client.active ? 'Ativo' : 'Bloqueado'}
                                  </span>
                                </td>
                                <td className="py-3 px-4">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleInspectClient(client)
                                      }
                                      className={`p-1.5 rounded-lg border cursor-pointer ${
                                        isDark
                                          ? 'border-slate-700 hover:bg-slate-800'
                                          : 'border-slate-200 hover:bg-slate-100'
                                      }`}
                                      title="Ver veículos e pedidos"
                                    >
                                      <Car className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openEditClientModal(client)
                                      }
                                      className={`p-1.5 rounded-lg border cursor-pointer ${
                                        isDark
                                          ? 'border-slate-700 hover:bg-slate-800'
                                          : 'border-slate-200 hover:bg-slate-100'
                                      }`}
                                      title="Editar cliente"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleToggleUserActive(client)
                                      }
                                      className={`p-1.5 rounded-lg border cursor-pointer ${
                                        client.active
                                          ? isDark
                                            ? 'border-slate-700 text-rose-400 hover:bg-rose-950/40'
                                            : 'border-slate-200 text-rose-600 hover:bg-rose-50'
                                          : isDark
                                          ? 'border-slate-700 text-emerald-400 hover:bg-emerald-950/40'
                                          : 'border-slate-200 text-emerald-700 hover:bg-emerald-50'
                                      }`}
                                      title={
                                        client.active
                                          ? 'Bloquear acesso'
                                          : 'Reativar acesso'
                                      }
                                    >
                                      {client.active ? (
                                        <UserX className="w-3.5 h-3.5" />
                                      ) : (
                                        <UserCheck className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== TAB 4: LOGS & COMPLAINTS ==================== */}
              {activeTab === 'logs' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div
                      className={`inline-flex rounded-lg border p-0.5 ${borderHairline} ${bgSubtle}`}
                    >
                      <button
                        type="button"
                        onClick={() => setLogsSubTab('complaints')}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                          logsSubTab === 'complaints'
                            ? isDark
                              ? 'bg-slate-800 text-white'
                              : 'bg-white text-slate-900 shadow-2xs'
                            : textMuted
                        }`}
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>
                          Reclamações & Cancelamentos ({complaintsList.length})
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setLogsSubTab('audit')}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                          logsSubTab === 'audit'
                            ? isDark
                              ? 'bg-slate-800 text-white'
                              : 'bg-white text-slate-900 shadow-2xs'
                            : textMuted
                        }`}
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Logs de Auditoria ({logs.length})</span>
                      </button>
                    </div>

                    {logsSubTab === 'audit' && (
                      <button
                        type="button"
                        onClick={handleExportLogsCsv}
                        className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                          isDark
                            ? 'border-slate-700 hover:bg-slate-800'
                            : 'border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Exportar Logs CSV</span>
                      </button>
                    )}
                  </div>

                  {logsSubTab === 'complaints' ? (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        {(
                          [
                            ['all', 'Todas'],
                            ['aberta', 'Abertas'],
                            ['em_analise', 'Em análise'],
                            ['resolvida', 'Resolvidas'],
                          ] as const
                        ).map(([statusKey, label]) => (
                          <button
                            key={statusKey}
                            type="button"
                            onClick={() => setComplaintFilter(statusKey)}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                              complaintFilter === statusKey
                                ? isDark
                                  ? 'bg-amber-400/15 border-amber-400/40 text-amber-300'
                                  : 'bg-slate-900 border-slate-900 text-white'
                                : `${borderHairline} ${textMuted}`
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <div
                        className={`rounded-xl border overflow-hidden ${bgSurface}`}
                      >
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs text-left">
                            <thead
                              className={`border-b ${borderHairline} ${bgSubtle} ${textMuted}`}
                            >
                              <tr>
                                <th className="py-3 px-4 font-semibold">
                                  Cliente · Filial
                                </th>
                                <th className="py-3 px-3 font-semibold">
                                  Categoria / Pedido
                                </th>
                                <th className="py-3 px-3 font-semibold">
                                  Resumo da ocorrência
                                </th>
                                <th className="py-3 px-3 font-semibold">
                                  Status Admin
                                </th>
                                <th className="py-3 px-4 font-semibold text-right">
                                  Atualizado
                                </th>
                              </tr>
                            </thead>
                            <tbody className={`divide-y ${borderHairline}`}>
                              {filteredComplaints.length === 0 ? (
                                <tr>
                                  <td
                                    colSpan={5}
                                    className={`py-8 text-center ${textMuted}`}
                                  >
                                    Nenhuma reclamação ou pendência encontrada.
                                  </td>
                                </tr>
                              ) : (
                                filteredComplaints.map((item) => {
                                  const st: ComplaintStatus =
                                    item.chat.complaintStatus ||
                                    (item.chat.status === 'resolvido'
                                      ? 'resolvida'
                                      : 'aberta');
                                  return (
                                    <tr
                                      key={item.chat.id}
                                      onClick={() =>
                                        void handleSelectComplaint(item.chat.id)
                                      }
                                      className={`cursor-pointer transition-colors ${
                                        isDark
                                          ? 'hover:bg-slate-800/60'
                                          : 'hover:bg-slate-50'
                                      }`}
                                    >
                                      <td className="py-3 px-4">
                                        <div className="font-semibold">
                                          {item.chat.customerName || item.chat.title}
                                        </div>
                                        <div
                                          className={`text-[11px] ${textMuted}`}
                                        >
                                          {item.chat.branch}
                                        </div>
                                      </td>
                                      <td className="py-3 px-3">
                                        <div>
                                          {CATEGORY_LABELS[item.chat.category] ||
                                            item.chat.category}
                                        </div>
                                        {item.chat.orderCode && (
                                          <div
                                            className={`text-[11px] font-mono ${textMuted}`}
                                          >
                                            {item.chat.orderCode}
                                          </div>
                                        )}
                                      </td>
                                      <td className="py-3 px-3 max-w-xs truncate">
                                        {item.reasonSummary}
                                      </td>
                                      <td className="py-3 px-3">
                                        <span className="inline-flex items-center gap-1.5 font-medium">
                                          <span
                                            className={`w-1.5 h-1.5 rounded-full ${
                                              st === 'resolvida'
                                                ? 'bg-emerald-500'
                                                : st === 'em_analise'
                                                ? 'bg-amber-500'
                                                : 'bg-rose-500'
                                            }`}
                                          />
                                          {COMPLAINT_STATUS_LABELS[st]}
                                        </span>
                                      </td>
                                      <td
                                        className={`py-3 px-4 text-right font-mono text-[11px] ${textMuted}`}
                                      >
                                        {formatDateTime(item.chat.updatedAt)}
                                      </td>
                                    </tr>
                                  );
                                })
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <div className="relative flex-1 max-w-sm">
                          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={logSearch}
                            onChange={(e) => setLogSearch(e.target.value)}
                            placeholder="Filtrar ação, responsável, alvo..."
                            className={`w-full h-9 pl-9 pr-3 rounded-lg border text-xs ${inputCls}`}
                          />
                        </div>

                        <select
                          value={logCategoryFilter}
                          onChange={(e) => setLogCategoryFilter(e.target.value)}
                          className={`h-9 px-3 rounded-lg border text-xs ${inputCls}`}
                        >
                          <option value="all">Todas categorias</option>
                          <option value="auth">Autenticação</option>
                          <option value="atendente">Atendentes</option>
                          <option value="cliente">Clientes</option>
                          <option value="atendimento">Atendimentos</option>
                          <option value="pedido">Pedidos</option>
                          <option value="reclamacao">Reclamações</option>
                        </select>

                        <select
                          value={logSeverityFilter}
                          onChange={(e) => setLogSeverityFilter(e.target.value)}
                          className={`h-9 px-3 rounded-lg border text-xs ${inputCls}`}
                        >
                          <option value="all">Todas severidades</option>
                          <option value="info">Info</option>
                          <option value="warning">Alerta</option>
                          <option value="critical">Crítico</option>
                        </select>
                      </div>

                      <div
                        className={`rounded-xl border overflow-hidden ${bgSurface}`}
                      >
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs text-left">
                            <thead
                              className={`border-b ${borderHairline} ${bgSubtle} ${textMuted}`}
                            >
                              <tr>
                                <th className="py-2.5 px-4 font-semibold">
                                  Data/Hora
                                </th>
                                <th className="py-2.5 px-3 font-semibold">
                                  Categoria
                                </th>
                                <th className="py-2.5 px-3 font-semibold">
                                  Responsável
                                </th>
                                <th className="py-2.5 px-3 font-semibold">
                                  Evento
                                </th>
                                <th className="py-2.5 px-4 font-semibold">
                                  Detalhes
                                </th>
                              </tr>
                            </thead>
                            <tbody className={`divide-y ${borderHairline}`}>
                              {filteredLogs.length === 0 ? (
                                <tr>
                                  <td
                                    colSpan={5}
                                    className={`py-8 text-center ${textMuted}`}
                                  >
                                    Nenhum evento de auditoria registrado.
                                  </td>
                                </tr>
                              ) : (
                                filteredLogs.map((log) => (
                                  <tr key={log.id}>
                                    <td
                                      className={`py-2.5 px-4 font-mono text-[11px] whitespace-nowrap ${textMuted}`}
                                    >
                                      {formatDateTime(log.createdAt)}
                                    </td>
                                    <td className="py-2.5 px-3 whitespace-nowrap">
                                      <span className="inline-flex items-center gap-1.5">
                                        <span
                                          className={`w-1.5 h-1.5 rounded-full ${
                                            log.severity === 'critical'
                                              ? 'bg-rose-500'
                                              : log.severity === 'warning'
                                              ? 'bg-amber-500'
                                              : 'bg-sky-500'
                                          }`}
                                        />
                                        {log.category}
                                      </span>
                                    </td>
                                    <td className="py-2.5 px-3 font-medium">
                                      {log.actorName}
                                    </td>
                                    <td className="py-2.5 px-3">
                                      <div className="font-semibold">
                                        {log.action}
                                      </div>
                                      <div
                                        className={`text-[11px] font-mono ${textMuted}`}
                                      >
                                        {log.target}
                                      </div>
                                    </td>
                                    <td
                                      className={`py-2.5 px-4 max-w-md ${textMuted}`}
                                    >
                                      {log.details}
                                    </td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* ==================== MODAL: CREATE / EDIT STAFF ==================== */}
      {staffModalMode && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
          onClick={() => setStaffModalMode(null)}
        >
          <div
            className={`w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden ${bgSurface}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`px-5 py-4 border-b ${borderHairline} flex items-center justify-between`}
            >
              <h2 className="font-display text-base font-bold">
                {staffModalMode === 'create'
                  ? 'Novo colaborador (Firebase Auth)'
                  : 'Editar colaborador'}
              </h2>
              <button
                type="button"
                onClick={() => setStaffModalMode(null)}
                className="p-1.5 rounded-lg hover:bg-slate-500/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSaveStaff(e)}
              className="p-5 space-y-3.5"
            >
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Nome completo
                </label>
                <input
                  type="text"
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="Ex.: Marcos Oliveira"
                  className={`w-full h-10 px-3 rounded-xl border text-sm ${inputCls}`}
                  required
                />
              </div>

              {staffModalMode === 'create' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      E-mail corporativo
                    </label>
                    <input
                      type="email"
                      value={staffEmail}
                      onChange={(e) => setStaffEmail(e.target.value)}
                      placeholder="marcos@rotapecas.com.br"
                      className={`w-full h-10 px-3 rounded-xl border text-sm ${inputCls}`}
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      Senha inicial (mínimo 6 caracteres)
                    </label>
                    <input
                      type="password"
                      value={staffPassword}
                      onChange={(e) => setStaffPassword(e.target.value)}
                      placeholder="Crie a senha inicial"
                      className={`w-full h-10 px-3 rounded-xl border text-sm ${inputCls}`}
                      required
                      minLength={6}
                    />
                  </div>
                </>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Filial
                  </label>
                  <select
                    value={staffBranch}
                    onChange={(e) => setStaffBranch(e.target.value)}
                    className={`w-full h-10 px-2.5 rounded-xl border text-xs ${inputCls}`}
                  >
                    {BRANCHES.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Papel
                  </label>
                  <select
                    value={staffRole}
                    onChange={(e) =>
                      setStaffRole(e.target.value as FirebaseRole)
                    }
                    className={`w-full h-10 px-2.5 rounded-xl border text-xs ${inputCls}`}
                  >
                    <option value="attendant">Atendente</option>
                    <option value="admin">Administrador</option>
                  </select>
                </div>
              </div>

              {staffFormError && (
                <p className="text-xs text-rose-500 font-medium" role="alert">
                  {staffFormError}
                </p>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setStaffModalMode(null)}
                  className={`h-10 px-4 rounded-xl border text-xs font-semibold cursor-pointer ${borderHairline}`}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={staffSaving}
                  className={`h-10 px-4 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-60 ${
                    isDark
                      ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                  }`}
                >
                  {staffSaving ? 'Salvando...' : 'Salvar conta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: CREATE / EDIT CLIENT ==================== */}
      {clientModalMode && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
          onClick={() => setClientModalMode(null)}
        >
          <div
            className={`w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border shadow-2xl ${bgSurface}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`px-5 py-4 border-b ${borderHairline} flex items-center justify-between`}
            >
              <h2 className="font-display text-base font-bold">
                {clientModalMode === 'create'
                  ? 'Novo cliente (CPF / B2B)'
                  : 'Editar cliente'}
              </h2>
              <button
                type="button"
                onClick={() => setClientModalMode(null)}
                className="p-1.5 rounded-lg hover:bg-slate-500/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSaveClient(e)}
              className="p-5 space-y-3.5"
            >
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setClAccountType('b2c')}
                  className={`h-9 rounded-lg border text-xs font-semibold cursor-pointer ${
                    clAccountType === 'b2c'
                      ? isDark
                        ? 'bg-amber-400 text-slate-950 border-amber-400'
                        : 'bg-slate-900 text-white border-slate-900'
                      : borderHairline
                  }`}
                >
                  Pessoa Física · CPF
                </button>
                <button
                  type="button"
                  onClick={() => setClAccountType('b2b')}
                  className={`h-9 rounded-lg border text-xs font-semibold cursor-pointer ${
                    clAccountType === 'b2b'
                      ? isDark
                        ? 'bg-amber-400 text-slate-950 border-amber-400'
                        : 'bg-slate-900 text-white border-slate-900'
                      : borderHairline
                  }`}
                >
                  Oficina B2B · CNPJ
                </button>
              </div>

              {clientModalMode === 'create' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      E-mail de acesso
                    </label>
                    <input
                      type="email"
                      value={clEmail}
                      onChange={(e) => setClEmail(e.target.value)}
                      placeholder="cliente@empresa.com"
                      className={`w-full h-10 px-3 rounded-xl border text-xs ${inputCls}`}
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      Senha inicial
                    </label>
                    <input
                      type="password"
                      value={clPassword}
                      onChange={(e) => setClPassword(e.target.value)}
                      placeholder="Mín. 6 caracteres"
                      className={`w-full h-10 px-3 rounded-xl border text-xs ${inputCls}`}
                      required
                      minLength={6}
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {clAccountType === 'b2b' ? 'Responsável' : 'Nome completo'}
                  </label>
                  <input
                    type="text"
                    value={clName}
                    onChange={(e) => setClName(e.target.value)}
                    className={`w-full h-10 px-3 rounded-xl border text-xs ${inputCls}`}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {clAccountType === 'b2b' ? 'CNPJ' : 'CPF'}
                  </label>
                  <input
                    type="text"
                    value={clDocument}
                    onChange={(e) =>
                      setClDocument(
                        clAccountType === 'b2b'
                          ? formatCnpjInput(e.target.value)
                          : formatCpfInput(e.target.value)
                      )
                    }
                    className={`w-full h-10 px-3 rounded-xl border text-xs font-mono ${inputCls}`}
                  />
                </div>
              </div>

              {clAccountType === 'b2b' && (
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Razão social / Nome da oficina
                  </label>
                  <input
                    type="text"
                    value={clCompanyName}
                    onChange={(e) => setClCompanyName(e.target.value)}
                    className={`w-full h-10 px-3 rounded-xl border text-xs ${inputCls}`}
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Telefone / WhatsApp
                  </label>
                  <input
                    type="tel"
                    value={clPhone}
                    onChange={(e) => setClPhone(e.target.value)}
                    className={`w-full h-10 px-3 rounded-xl border text-xs ${inputCls}`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Filial preferida
                  </label>
                  <select
                    value={clBranch}
                    onChange={(e) => setClBranch(e.target.value)}
                    className={`w-full h-10 px-2.5 rounded-xl border text-xs ${inputCls}`}
                  >
                    {BRANCHES.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Cidade
                  </label>
                  <input
                    type="text"
                    value={clCity}
                    onChange={(e) => setClCity(e.target.value)}
                    className={`w-full h-10 px-3 rounded-xl border text-xs ${inputCls}`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Endereço de entrega
                  </label>
                  <input
                    type="text"
                    value={clAddress}
                    onChange={(e) => setClAddress(e.target.value)}
                    className={`w-full h-10 px-3 rounded-xl border text-xs ${inputCls}`}
                  />
                </div>
              </div>

              {clAccountType === 'b2b' && (
                <label className="flex items-center gap-2.5 text-xs cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={clBilled}
                    onChange={(e) => setClBilled(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                  <span>
                    Liberar pagamento <strong>Faturado (Empresa B2B)</strong>
                  </span>
                </label>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Observações internas (visível apenas para admin)
                </label>
                <textarea
                  rows={2}
                  value={clAdminNotes}
                  onChange={(e) => setClAdminNotes(e.target.value)}
                  className={`w-full p-2.5 rounded-xl border text-xs ${inputCls}`}
                />
              </div>

              {clFormError && (
                <p className="text-xs text-rose-500 font-medium" role="alert">
                  {clFormError}
                </p>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setClientModalMode(null)}
                  className={`h-10 px-4 rounded-xl border text-xs font-semibold cursor-pointer ${borderHairline}`}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={clSaving}
                  className={`h-10 px-4 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-60 ${
                    isDark
                      ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                  }`}
                >
                  {clSaving ? 'Salvando...' : 'Salvar cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== DRAWER: CLIENT VEHICLES & ORDERS ==================== */}
      {inspectClient && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex justify-end"
          onClick={() => setInspectClient(null)}
        >
          <div
            className={`w-full max-w-md h-full border-l overflow-y-auto p-5 space-y-5 ${bgSurface}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold">
                  {inspectClient.companyName || inspectClient.name}
                </h2>
                <p className={`text-xs ${textMuted}`}>
                  {inspectClient.email} · {inspectClient.document || 'Sem doc.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectClient(null)}
                className="p-1.5 rounded-lg hover:bg-slate-500/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className={`p-3.5 rounded-xl border space-y-1 text-xs ${borderHairline} ${bgSubtle}`}>
              <div className="flex items-center gap-2 font-semibold">
                <Building2 className="w-3.5 h-3.5" />
                <span>{inspectClient.branch}</span>
              </div>
              <div className={textMuted}>
                Telefone: {inspectClient.phone || '—'}
              </div>
              <div className={textMuted}>
                Endereço: {inspectClient.address || '—'} {inspectClient.city ? `· ${inspectClient.city}` : ''}
              </div>
              {inspectClient.adminNotes && (
                <div className="pt-1.5 text-amber-600 dark:text-amber-300">
                  Nota: {inspectClient.adminNotes}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider">
                Veículos cadastrados ({inspectVehicles.length})
              </h3>
              {loadingVehicles ? (
                <p className={`text-xs ${textMuted}`}>Carregando garagem...</p>
              ) : inspectVehicles.length === 0 ? (
                <p className={`text-xs ${textMuted}`}>
                  Nenhum veículo cadastrado por este cliente.
                </p>
              ) : (
                <div className="space-y-2">
                  {inspectVehicles.map((v) => (
                    <div
                      key={v.id}
                      className={`p-3 rounded-xl border text-xs ${borderHairline}`}
                    >
                      <div className="font-semibold">
                        {v.brand} {v.model} ({v.year})
                      </div>
                      <div className={`font-mono text-[11px] ${textMuted}`}>
                        {v.plate ? `Placa ${v.plate}` : 'Sem placa'}{' '}
                        {v.engine ? `· ${v.engine}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider">
                Pedidos deste cliente
              </h3>
              {(() => {
                const clientOrders = orders.filter(
                  (o) =>
                    o.clientUid === inspectClient.uid ||
                    (inspectClient.phone &&
                      o.customerPhone === inspectClient.phone)
                );
                if (clientOrders.length === 0) {
                  return (
                    <p className={`text-xs ${textMuted}`}>
                      Nenhum pedido registrado.
                    </p>
                  );
                }
                return (
                  <div className="space-y-2">
                    {clientOrders.map((o) => (
                      <div
                        key={o.orderCode}
                        className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${borderHairline}`}
                      >
                        <div>
                          <div className="font-mono font-semibold">
                            {o.orderCode}
                          </div>
                          <div className={`text-[11px] ${textMuted}`}>
                            {o.stage} · {o.paymentMethod || '—'}
                          </div>
                        </div>
                        <div className="font-mono font-bold tabular-nums">
                          {formatCurrency(o.amount)}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ==================== DRAWER: COMPLAINT INSPECTION ==================== */}
      {selectedComplaintItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex justify-end"
          onClick={() => setSelectedComplaintId(null)}
        >
          <div
            className={`w-full max-w-lg h-full border-l flex flex-col ${bgSurface}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`px-5 py-4 border-b ${borderHairline} flex items-start justify-between gap-3`}
            >
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold truncate">
                  {selectedComplaintItem.chat.customerName ||
                    selectedComplaintItem.chat.title}
                </h2>
                <p className={`text-xs ${textMuted}`}>
                  {selectedComplaintItem.chat.branch} ·{' '}
                  {CATEGORY_LABELS[selectedComplaintItem.chat.category] ||
                    selectedComplaintItem.chat.category}
                  {selectedComplaintItem.chat.orderCode
                    ? ` · ${selectedComplaintItem.chat.orderCode}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedComplaintId(null)}
                className="p-1.5 rounded-lg hover:bg-slate-500/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {selectedComplaintItem.relatedOrder?.pendingReason && (
                <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs">
                  <div className="font-bold text-amber-600 dark:text-amber-300">
                    Motivo da pendência / cancelamento
                  </div>
                  <p className="mt-1">
                    {selectedComplaintItem.relatedOrder.pendingReason}
                  </p>
                </div>
              )}

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider">
                  Histórico do atendimento
                </h3>
                {loadingComplaintMsgs ? (
                  <p className={`text-xs ${textMuted}`}>
                    Carregando mensagens...
                  </p>
                ) : complaintMessages.length === 0 ? (
                  <p className={`text-xs ${textMuted}`}>
                    Sem mensagens registradas.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {complaintMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`p-2.5 rounded-xl border text-xs ${borderHairline} ${bgSubtle}`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-semibold">
                            {msg.authorName}{' '}
                            {msg.visibility === 'attendant_only'
                              ? '(Nota interna)'
                              : ''}
                          </span>
                          <span className={`text-[10px] font-mono ${textMuted}`}>
                            {formatDateTime(msg.timestamp)}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap leading-relaxed">
                          {msg.text}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <form
                onSubmit={(e) => void handleSaveComplaintUpdate(e)}
                className={`pt-4 border-t ${borderHairline} space-y-3`}
              >
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Status administrativo da reclamação
                  </label>
                  <select
                    value={complaintStatusDraft}
                    onChange={(e) =>
                      setComplaintStatusDraft(e.target.value as ComplaintStatus)
                    }
                    className={`w-full h-10 px-3 rounded-xl border text-xs ${inputCls}`}
                  >
                    <option value="aberta">Aberta</option>
                    <option value="em_analise">Em análise</option>
                    <option value="resolvida">Resolvida (encerra caso)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Parecer / anotação do administrador
                  </label>
                  <textarea
                    rows={3}
                    value={complaintNoteDraft}
                    onChange={(e) => setComplaintNoteDraft(e.target.value)}
                    placeholder="Registre a tratativa, estorno ou orientação para a filial..."
                    className={`w-full p-3 rounded-xl border text-xs ${inputCls}`}
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingComplaint}
                  className={`w-full h-10 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 ${
                    isDark
                      ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {savingComplaint ? 'Salvando...' : 'Salvar tratativa'}
                  </span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-slate-900 text-white border border-slate-700 shadow-lg text-xs font-medium flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};
