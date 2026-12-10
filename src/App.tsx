import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AuthMeResponse,
  ConfiguracaoDTO,
  ExpedienteDetalheResponse,
} from '../shared/types';
import { AccountModal } from './components/AccountModal';
import { BottomNav, type AppTab } from './components/BottomNav';
import { ConfiguracoesView } from './components/ConfiguracoesView';
import { ExpedienteView } from './components/ExpedienteView';
import { HistoricoView } from './components/HistoricoView';
import { OnboardingSetup } from './components/OnboardingSetup';
import { ResumoView } from './components/ResumoView';
import { Toast, type ToastMessage } from './components/Toast';
import { TopBar } from './components/TopBar';
import { api, subscribeSyncState, type SyncState } from './lib/api';
import { getLocalTodayStr } from './lib/format';

export function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('expediente');
  const [selectedShiftDate, setSelectedShiftDate] = useState<string | null>(null);
  const [activeShiftDate, setActiveShiftDate] = useState<string>(() =>
    getLocalTodayStr()
  );
  const [expedienteAtual, setExpedienteAtual] =
    useState<ExpedienteDetalheResponse | null>(null);
  const [config, setConfig] = useState<ConfiguracaoDTO | null>(null);
  const [auth, setAuth] = useState<AuthMeResponse | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [focusConfigSection, setFocusConfigSection] = useState<'botoes' | null>(
    null
  );

  const [loadingHoje, setLoadingHoje] = useState(true);
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const [dbConnected, setDbConnected] = useState<boolean | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback(
    (type: 'success' | 'error' | 'info', text: string) => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), type, text });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 3400);
    },
    []
  );

  useEffect(() => {
    const unsubscribe = subscribeSyncState((state, errorMsg) => {
      setSyncState(state);
      if (state === 'saved') {
        setDbConnected(true);
      } else if (state === 'error' && errorMsg) {
        setDbConnected(false);
      }
    });
    return unsubscribe;
  }, []);

  const loadAuth = useCallback(async () => {
    try {
      const me = await api.getAuthMe();
      setAuth(me);
    } catch {
      // ignora silenciosamente se offline
    }
  }, []);

  const loadExpediente = useCallback(
    async (explicitDate?: string | null) => {
      setLoadingHoje(true);
      try {
        const detalhe = explicitDate
          ? await api.getExpediente(explicitDate, activeShiftDate)
          : await api.getExpedienteAtual();

        setExpedienteAtual(detalhe);
        setConfig(detalhe.config);
        setActiveShiftDate(detalhe.turnoInfo.operationalDate);
        if (!explicitDate) {
          setSelectedShiftDate(detalhe.turnoInfo.operationalDate);
        }
        setDbConnected(true);
      } catch (err) {
        setDbConnected(false);
        notify(
          'error',
          err instanceof Error
            ? err.message
            : 'Erro ao conectar com o MongoDB.'
        );
      } finally {
        setLoadingHoje(false);
      }
    },
    [activeShiftDate, notify]
  );

  useEffect(() => {
    loadAuth();
    loadExpediente(null);
  }, []);

  // Revalida o turno ativo quando o app volta ao foco (ex.: virou 09:00 ou voltou da tela bloqueada)
  useEffect(() => {
    const onFocus = () => {
      if (!selectedShiftDate || selectedShiftDate === activeShiftDate) {
        loadExpediente(null);
      }
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [selectedShiftDate, activeShiftDate, loadExpediente]);

  const handleSelectExpedienteDate = (dateStr: string) => {
    setSelectedShiftDate(dateStr);
    loadExpediente(dateStr);
  };

  const handleHojeUpdated = (novoDetalhe: ExpedienteDetalheResponse) => {
    setExpedienteAtual(novoDetalhe);
    setConfig(novoDetalhe.config);
    setActiveShiftDate(novoDetalhe.turnoInfo.operationalDate);
    setRefreshTrigger((v) => v + 1);
  };

  const handleGlobalDataChanged = () => {
    loadExpediente(selectedShiftDate);
    setRefreshTrigger((v) => v + 1);
  };

  const handleConfigSaved = (updated: ConfiguracaoDTO) => {
    setConfig(updated);
    // Se alterou horário de expediente, reavalia qual é o turno ativo atual
    setSelectedShiftDate(null);
    loadExpediente(null);
    setRefreshTrigger((v) => v + 1);
  };

  const handleAuthChanged = async () => {
    await loadAuth();
    setSelectedShiftDate(null);
    await loadExpediente(null);
    setRefreshTrigger((v) => v + 1);
  };

  const needsOnboarding =
    !loadingHoje && config !== null && !config.configuracaoInicialConcluida;

  if (needsOnboarding && config) {
    return (
      <>
        <Toast toast={toast} onDismiss={() => setToast(null)} />
        <OnboardingSetup
          initialConfig={config}
          auth={auth}
          onOpenAccount={() => setAccountModalOpen(true)}
          onCompleted={handleConfigSaved}
          onNotify={notify}
        />
        {accountModalOpen && (
          <AccountModal
            auth={auth}
            onClose={() => setAccountModalOpen(false)}
            onAuthChanged={handleAuthChanged}
            onNotify={notify}
          />
        )}
      </>
    );
  }

  return (
    <div className="min-h-dvh bg-black text-[#EDEDED]">
      <TopBar
        operationalDate={expedienteAtual?.data ?? activeShiftDate}
        turnoInfo={expedienteAtual?.turnoInfo}
        ehFechamentoFolha={expedienteAtual?.ehFechamentoFolha ?? false}
        syncState={syncState}
        dbConnected={dbConnected}
        auth={auth}
        onOpenAccount={() => setAccountModalOpen(true)}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />

      <main className="mx-auto max-w-lg px-4 pt-4 pb-28">
        {activeTab === 'expediente' && (
          <ExpedienteView
            detalhe={expedienteAtual}
            activeShiftDate={activeShiftDate}
            loading={loadingHoje}
            onSelectDate={handleSelectExpedienteDate}
            onUpdated={handleHojeUpdated}
            onOpenCustomButtons={() => {
              setFocusConfigSection('botoes');
              setActiveTab('ajustes');
            }}
            onNotify={notify}
          />
        )}

        {activeTab === 'resumo' && (
          <ResumoView
            activeShiftDate={activeShiftDate}
            refreshTrigger={refreshTrigger}
            onNotify={notify}
          />
        )}

        {activeTab === 'historico' && (
          <HistoricoView
            activeShiftDate={activeShiftDate}
            refreshTrigger={refreshTrigger}
            onDataChanged={handleGlobalDataChanged}
            onNotify={notify}
          />
        )}

        {activeTab === 'ajustes' && (
          <ConfiguracoesView
            config={config}
            auth={auth}
            focusSection={focusConfigSection}
            onClearFocusSection={() => setFocusConfigSection(null)}
            onOpenAccount={() => setAccountModalOpen(true)}
            onConfigSaved={handleConfigSaved}
            onNotify={notify}
          />
        )}
      </main>

      <BottomNav activeTab={activeTab} onChange={setActiveTab} />

      {accountModalOpen && (
        <AccountModal
          auth={auth}
          onClose={() => setAccountModalOpen(false)}
          onAuthChanged={handleAuthChanged}
          onNotify={notify}
        />
      )}
    </div>
  );
}

export default App;
