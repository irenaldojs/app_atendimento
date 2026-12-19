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
} {
  const params = new URLSearchParams(window.location.search);
  const rawMode = params.get('modo') || params.get('view');
  const mode =
    rawMode === 'atendente' || window.location.hash === '#/atendente'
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
  };
}

export default function App() {
  const initialUrl = parseUrlEntry();

  const [viewMode, setViewMode] = useState<'client' | 'attendant'>(
    initialUrl.mode
  );
  const [entryOrigin, setEntryOrigin] = useState<EntryOrigin>(initialUrl.origin);
  const [session, setSession] = useState<UserSession | null>(() => {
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
      if (window.location.hash !== '#/atendente') {
        window.history.replaceState(null, '', '#/atendente');
      }
    } else {
      if (viewMode === 'attendant') {
        setViewMode('client');
      }
      if (window.location.hash === '#/atendente') {
        window.history.replaceState(null, '', '#/cliente');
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
          window.history.replaceState(null, '', '#/cliente');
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
      window.history.replaceState(null, '', '#/atendente');
    } else {
      setViewMode('client');
      window.history.replaceState(null, '', '#/cliente');
    }
  };

  const handleLogout = () => {
    clearSession();
    setSession(null);
    setViewMode('client');
    window.history.replaceState(null, '', '#/cliente');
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
        setViewMode('attendant');
        window.history.replaceState(null, '', '#/atendente');
      }}
      onSimulateOriginLink={handleSimulateOriginLink}
    />
  );
}
