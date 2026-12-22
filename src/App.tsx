import { useEffect, useState } from 'react';
import { AttendantDashboard } from './components/AttendantDashboard';
import { ClientChatScreen } from './components/ClientChatScreen';
import {
  BRANCHES,
  clearSession,
  formatPhoneDisplay,
  generateUidFromPhone,
  loadSession,
  normalizePhone,
  saveSession,
} from './services/storage';
import { EntryOrigin, UserSession } from './types/chat';

function parseUrlEntry(): {
  mode: 'client' | 'attendant';
  origin: EntryOrigin;
  whatsappPhone?: string;
  whatsappName?: string;
  whatsappCity?: string;
  attendantPhone?: string;
} {
  const params = new URLSearchParams(window.location.search);
  const pathMatch = window.location.pathname.match(/^\/atendente\/([^/]+)\/?$/);
  const rawAttendantPhone = pathMatch ? decodeURIComponent(pathMatch[1]) : '';
  const attendantDigits = normalizePhone(rawAttendantPhone);
  const attendantPhone =
    attendantDigits.length >= 10 ? formatPhoneDisplay(attendantDigits) : undefined;

  const rawMode = params.get('modo') || params.get('view');
  const mode =
    attendantPhone ||
    rawMode === 'atendente' ||
    window.location.pathname === '/atendente' ||
    window.location.hash === '#/atendente'
      ? 'attendant'
      : 'client';

  const rawOrigin = (
    params.get('origem') ||
    params.get('utm_source') ||
    'direto'
  ).toLowerCase();

  const origin: EntryOrigin =
    rawOrigin === 'whatsapp'
      ? 'whatsapp'
      : rawOrigin === 'instagram'
      ? 'instagram'
      : rawOrigin === 'facebook'
      ? 'facebook'
      : 'direto';

  const rawPhone =
    params.get('tel') || params.get('phone') || params.get('whatsapp') || '';
  const digits = normalizePhone(rawPhone);

  return {
    mode,
    origin,
    whatsappPhone:
      origin === 'whatsapp' && digits.length >= 10
        ? formatPhoneDisplay(digits)
        : undefined,
    whatsappName: params.get('nome') || params.get('name') || undefined,
    whatsappCity: params.get('cidade') || params.get('city') || undefined,
    attendantPhone,
  };
}

export default function App() {
  const initialUrl = parseUrlEntry();

  const [viewMode, setViewMode] = useState<'client' | 'attendant'>(
    initialUrl.mode
  );
  const [entryOrigin, setEntryOrigin] = useState<EntryOrigin>(initialUrl.origin);
  const [session, setSession] = useState<UserSession | null>(() => {
    if (initialUrl.mode === 'attendant') {
      const phone = initialUrl.attendantPhone || '(11) 99999-0001';
      const digits = normalizePhone(phone);
      const uid = `uid_atendente_${digits}`;
      const attendantSession: UserSession = {
        id: uid,
        uid,
        name: initialUrl.attendantPhone || 'Marcos Oliveira',
        contact: phone,
        profileType: 'attendant',
        isAnonymous: false,
        origin: 'direto',
        branch: BRANCHES[0],
        loggedInAt: new Date().toISOString(),
      };
      saveSession(attendantSession);
      return attendantSession;
    }
    if (initialUrl.whatsappPhone) {
      const uid = generateUidFromPhone(initialUrl.whatsappPhone);
      const waSession: UserSession = {
        id: uid,
        uid,
        name: initialUrl.whatsappName || initialUrl.whatsappPhone,
        contact: initialUrl.whatsappPhone,
        city: initialUrl.whatsappCity,
        profileType: initialUrl.whatsappName ? 'b2c' : 'anon',
        isAnonymous: !initialUrl.whatsappName,
        origin: 'whatsapp',
        branch: BRANCHES[0],
        loggedInAt: new Date().toISOString(),
      };
      saveSession(waSession);
      return waSession;
    }
    return loadSession();
  });

  const isEmployee = (s: UserSession | null) => s?.profileType === 'attendant';

  useEffect(() => {
    if (isEmployee(session)) {
      if (viewMode !== 'attendant') {
        setViewMode('attendant');
      }
      const digits = normalizePhone(session?.contact || '');
      const targetPath = digits.length >= 10 ? `/atendente/${digits}` : '/atendente';
      if (window.location.pathname !== targetPath) {
        window.history.replaceState(null, '', targetPath);
      }
    } else {
      if (viewMode === 'attendant') {
        setViewMode('client');
      }
      if (
        window.location.pathname.startsWith('/atendente') ||
        window.location.hash === '#/atendente'
      ) {
        window.history.replaceState(null, '', '/#/cliente');
      }
    }
  }, [session, viewMode]);

  useEffect(() => {
    const handleHashChange = () => {
      if (window.location.hash === '#/atendente') {
        if (isEmployee(session)) {
          setViewMode('attendant');
        } else {
          setViewMode('client');
          window.history.replaceState(null, '', '/#/cliente');
        }
      } else if (window.location.hash === '#/cliente') {
        setViewMode('client');
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [session]);

  const handleStartSession = (newSession: UserSession) => {
    saveSession(newSession);
    setSession(newSession);
    if (isEmployee(newSession)) {
      setViewMode('attendant');
      const digits = normalizePhone(newSession.contact || '');
      const targetPath = digits.length >= 10 ? `/atendente/${digits}` : '/atendente';
      window.history.replaceState(null, '', targetPath);
    } else {
      setViewMode('client');
      window.history.replaceState(null, '', '/#/cliente');
    }
  };

  const handleLogout = () => {
    clearSession();
    setSession(null);
    setViewMode('client');
    window.history.replaceState(null, '', '/#/cliente');
  };

  const handleSimulateOriginLink = (origin: EntryOrigin) => {
    setEntryOrigin(origin);
    if (origin === 'whatsapp') {
      const phone = '(11) 98765-4321';
      const uid = generateUidFromPhone(phone);
      const waSession: UserSession = {
        id: uid,
        uid,
        name: phone,
        contact: phone,
        profileType: 'anon',
        isAnonymous: true,
        origin: 'whatsapp',
        branch: BRANCHES[0],
        loggedInAt: new Date().toISOString(),
      };
      saveSession(waSession);
      setSession(waSession);
    } else {
      clearSession();
      setSession(null);
    }
  };

  if (viewMode === 'attendant') {
    return (
      <AttendantDashboard
        onBackToClient={() => {
          setViewMode('client');
          window.history.replaceState(null, '', '#/cliente');
        }}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <ClientChatScreen
      session={session}
      entryOrigin={entryOrigin}
      onStartSession={handleStartSession}
      onLogout={handleLogout}
      onOpenAttendant={() => {
        const attendantSession: UserSession = {
          id: 'uid_atendente_11999990001',
          uid: 'uid_atendente_11999990001',
          name: 'Marcos Oliveira',
          contact: '(11) 99999-0001',
          profileType: 'attendant',
          isAnonymous: false,
          origin: 'direto',
          branch: BRANCHES[0],
          loggedInAt: new Date().toISOString(),
        };
        saveSession(attendantSession);
        setSession(attendantSession);
        setViewMode('attendant');
        window.history.replaceState(null, '', '/atendente');
      }}
      onSimulateOriginLink={handleSimulateOriginLink}
    />
  );
}
