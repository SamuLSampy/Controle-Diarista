import { useCallback, useEffect, useRef, useState } from 'react';
import { parseDateStr } from '../shared/dates';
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
import {
  api,
  prefetchCalendario,
  prefetchResumo,
  subscribeSyncState,
  type SyncState,
} from './lib/api';
import {
  getCachedAuth,
  getCachedExpediente,
  getLatestCachedExpediente,
  invalidateFinancialCaches,
  resolveCacheScope,
  setCachedAuth,
  setCachedExpediente,
} from './lib/cache';
import { getLocalTodayStr } from './lib/format';

export function App() {
  const initialAuth = getCachedAuth();
  const initialScope = resolveCacheScope(initialAuth);
  const initialExp = getLatestCachedExpediente(initialScope);

  const [activeTab, setActiveTab] = useState<AppTab>('expediente');
  const [selectedShiftDate, setSelectedShiftDate] = useState<string | null>(
    () => initialExp?.data ?? null
  );
  const [activeShiftDate, setActiveShiftDate] = useState<string>(
    () => initialExp?.turnoInfo.operationalDate ?? getLocalTodayStr()
  );
  const [expedienteAtual, setExpedienteAtual] =
    useState<ExpedienteDetalheResponse | null>(() => initialExp);
  const [config, setConfig] = useState<ConfiguracaoDTO | null>(
    () => initialExp?.config ?? null
  );
  const [auth, setAuth] = useState<AuthMeResponse | null>(() => initialAuth);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [focusConfigSection, setFocusConfigSection] = useState<'botoes' | null>(
    null
  );

  const [loadingHoje, setLoadingHoje] = useState(() => initialExp === null);
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const [dbConnected, setDbConnected] = useState<boolean | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const expReqIdRef = useRef(0);
  const cacheScope = resolveCacheScope(auth);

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

  const warmBackgroundTabs = useCallback(
    (scope: string, opDate: string) => {
      const { year, month } = parseDateStr(opDate);
      void prefetchResumo(scope, 'folha', opDate);
      void prefetchCalendario(scope, year, month);
    },
    []
  );

  const loadBootstrap = useCallback(async () => {
    const reqId = ++expReqIdRef.current;
    try {
      const boot = await api.getBootstrap();
      if (reqId !== expReqIdRef.current) return;

      const nextScope = resolveCacheScope(boot.auth);
      setAuth(boot.auth);
      setCachedAuth(boot.auth);

      setExpedienteAtual(boot.expedienteAtual);
      setConfig(boot.expedienteAtual.config);
      setActiveShiftDate(boot.expedienteAtual.turnoInfo.operationalDate);
      setSelectedShiftDate(boot.expedienteAtual.turnoInfo.operationalDate);
      setCachedExpediente(nextScope, boot.expedienteAtual, true);
      setDbConnected(true);
      setLoadingHoje(false);

      if (boot.expedienteAtual.config.configuracaoInicialConcluida) {
        warmBackgroundTabs(
          nextScope,
          boot.expedienteAtual.turnoInfo.operationalDate
        );
      }
    } catch (err) {
      if (reqId !== expReqIdRef.current) return;
      setDbConnected(false);
      setLoadingHoje(false);
      notify(
        'error',
        err instanceof Error
          ? err.message
          : 'Erro ao conectar com o MongoDB.'
      );
    }
  }, [notify, warmBackgroundTabs]);

  const loadExpediente = useCallback(
    async (explicitDate?: string | null, scopeOverride?: string) => {
      const scope = scopeOverride ?? cacheScope;
      const reqId = ++expReqIdRef.current;

      if (explicitDate) {
        const cached = getCachedExpediente(scope, explicitDate);
        if (cached) {
          setExpedienteAtual(cached);
          setConfig(cached.config);
          setLoadingHoje(false);
        } else {
          setLoadingHoje(true);
        }
      } else if (!expedienteAtual) {
        setLoadingHoje(true);
      }

      try {
        const detalhe = explicitDate
          ? await api.getExpediente(explicitDate, activeShiftDate)
          : await api.getExpedienteAtual();

        if (reqId !== expReqIdRef.current) return;

        setExpedienteAtual(detalhe);
        setConfig(detalhe.config);
        setActiveShiftDate(detalhe.turnoInfo.operationalDate);
        if (!explicitDate) {
          setSelectedShiftDate(detalhe.turnoInfo.operationalDate);
        }
        setCachedExpediente(scope, detalhe, !explicitDate);
        setDbConnected(true);
      } catch (err) {
        if (reqId !== expReqIdRef.current) return;
        setDbConnected(false);
        notify(
          'error',
          err instanceof Error
            ? err.message
            : 'Erro ao conectar com o MongoDB.'
        );
      } finally {
        if (reqId === expReqIdRef.current) {
          setLoadingHoje(false);
        }
      }
    },
    [activeShiftDate, cacheScope, expedienteAtual, notify]
  );

  useEffect(() => {
    loadBootstrap();
  }, []);

  // Revalida o turno ativo quando o app volta ao foco (ex.: virou o horário ou reabriu PWA)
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
    setCachedExpediente(
      cacheScope,
      novoDetalhe,
      novoDetalhe.data === novoDetalhe.turnoInfo.operationalDate
    );
    invalidateFinancialCaches(cacheScope);
    setRefreshTrigger((v) => v + 1);
  };

  const handleGlobalDataChanged = () => {
    invalidateFinancialCaches(cacheScope);
    loadExpediente(selectedShiftDate);
    setRefreshTrigger((v) => v + 1);
  };

  const handleConfigSaved = (updated: ConfiguracaoDTO) => {
    setConfig(updated);
    invalidateFinancialCaches(cacheScope);
    setSelectedShiftDate(null);
    loadExpediente(null);
    setRefreshTrigger((v) => v + 1);
  };

  const handleAuthChanged = async () => {
    setSelectedShiftDate(null);
    setExpedienteAtual(null);
    setLoadingHoje(true);
    await loadBootstrap();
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
            cacheScope={cacheScope}
            activeShiftDate={activeShiftDate}
            refreshTrigger={refreshTrigger}
            onNotify={notify}
          />
        )}

        {activeTab === 'historico' && (
          <HistoricoView
            cacheScope={cacheScope}
            config={config}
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
