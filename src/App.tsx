import { useCallback, useEffect, useRef, useState } from 'react';
import { getOperationalShiftInfo, parseDateStr } from '../shared/dates';
import type {
  AuthMeResponse,
  ConfiguracaoDTO,
  ExpedienteDetalheResponse,
  SlotTurnoRef,
} from '../shared/types';
import { AccountModal } from './components/AccountModal';
import { AdminView } from './components/AdminView';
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
  getLatestCachedConfig,
  invalidateFinancialCaches,
  resolveCacheScope,
  setCachedAuth,
  setCachedExpediente,
} from './lib/cache';
import { getLocalTimeHHmm, getLocalTodayStr } from './lib/format';

function computeLiveOperationalDate(cfg: ConfiguracaoDTO | null): string {
  const today = getLocalTodayStr();
  if (!cfg) return today;
  return getOperationalShiftInfo(
    today,
    getLocalTimeHHmm(),
    cfg.horarioInicioExpediente,
    cfg.horarioFimExpediente
  ).operationalDate;
}

export function App() {
  const initialAuth = getCachedAuth();
  const initialScope = resolveCacheScope(initialAuth);
  const initialConfig = getLatestCachedConfig(initialScope);
  const initialShiftDate = computeLiveOperationalDate(initialConfig);
  const initialExp = getCachedExpediente(initialScope, initialShiftDate);

  const [activeTab, setActiveTab] = useState<AppTab>('expediente');
  const [selectedShiftDate, setSelectedShiftDate] = useState<string | null>(
    () => initialShiftDate
  );
  const [selectedExtraId, setSelectedExtraId] = useState<string | null>(null);
  const [activeShiftDate, setActiveShiftDate] = useState<string>(
    () => initialShiftDate
  );
  const [expedienteAtual, setExpedienteAtual] =
    useState<ExpedienteDetalheResponse | null>(() => initialExp);
  const [config, setConfig] = useState<ConfiguracaoDTO | null>(
    () => initialExp?.config ?? initialConfig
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
  const mountTimeRef = useRef(Date.now());
  const cacheScope = resolveCacheScope(auth);
  const isAdmin = Boolean(auth?.isAdmin);

  useEffect(() => {
    if (!isAdmin && activeTab === 'admin') {
      setActiveTab('expediente');
    }
  }, [isAdmin, activeTab]);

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
      // Sempre aplica o estado de autenticação do servidor mesmo se outra chamada de expediente tiver sido disparada
      const nextScope = resolveCacheScope(boot.auth);
      setAuth(boot.auth);
      setCachedAuth(boot.auth);

      if (reqId !== expReqIdRef.current) return;

      setExpedienteAtual(boot.expedienteAtual);
      setConfig(boot.expedienteAtual.config);
      setActiveShiftDate(boot.expedienteAtual.turnoInfo.operationalDate);
      setSelectedShiftDate(boot.expedienteAtual.data);
      setSelectedExtraId(boot.expedienteAtual.extraAtivo?._id ?? null);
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
    async (
      explicitDate?: string | null,
      scopeOverride?: string,
      explicitExtraId?: string | null
    ) => {
      const scope = scopeOverride ?? cacheScope;
      const reqId = ++expReqIdRef.current;

      if (explicitDate) {
        const cached = getCachedExpediente(scope, explicitDate, explicitExtraId);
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
          ? await api.getExpediente(explicitDate, explicitExtraId)
          : await api.getExpedienteAtual();

        if (reqId !== expReqIdRef.current) return;

        setExpedienteAtual(detalhe);
        setConfig(detalhe.config);
        setActiveShiftDate(detalhe.turnoInfo.operationalDate);
        if (!explicitDate) {
          setSelectedShiftDate(detalhe.data);
          setSelectedExtraId(detalhe.extraAtivo?._id ?? null);
        } else {
          setSelectedExtraId(detalhe.extraAtivo?._id ?? null);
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
    [cacheScope, expedienteAtual, notify]
  );

  useEffect(() => {
    loadBootstrap();
  }, []);

  // Revalida o turno ativo quando o app volta ao foco/visibilidade (ex.: virou o turno ou reabriu PWA)
  useEffect(() => {
    const syncActiveShiftOnResume = (event?: Event) => {
      if (document.visibilityState === 'hidden') return;
      // Ignora pageshow do carregamento inicial (evita cancelar o loadBootstrap)
      if (
        event?.type === 'pageshow' &&
        !(event as PageTransitionEvent).persisted
      ) {
        return;
      }
      // Ignora focus/visibility disparado logo na montagem enquanto bootstrap ainda executa
      if (Date.now() - mountTimeRef.current < 1500) {
        return;
      }
      const liveDate = computeLiveOperationalDate(config);
      if (liveDate !== activeShiftDate) {
        setActiveShiftDate(liveDate);
        setSelectedShiftDate(liveDate);
        setSelectedExtraId(null);
        setRefreshTrigger((v) => v + 1);
        loadExpediente(null);
      } else if (
        !selectedShiftDate ||
        selectedShiftDate === activeShiftDate ||
        selectedExtraId !== null
      ) {
        // Sempre revalida automaticamente ao voltar pro app (troca de extra -> turno normal quando entrar no turno!)
        loadExpediente(null);
      }
    };
    window.addEventListener('focus', syncActiveShiftOnResume);
    window.addEventListener('pageshow', syncActiveShiftOnResume);
    document.addEventListener('visibilitychange', syncActiveShiftOnResume);
    return () => {
      window.removeEventListener('focus', syncActiveShiftOnResume);
      window.removeEventListener('pageshow', syncActiveShiftOnResume);
      document.removeEventListener('visibilitychange', syncActiveShiftOnResume);
    };
  }, [config, selectedShiftDate, selectedExtraId, activeShiftDate, loadExpediente]);

  const handleSelectExpedienteDate = (dateStr: string) => {
    setSelectedShiftDate(dateStr);
    setSelectedExtraId(null);
    loadExpediente(dateStr, undefined, null);
  };

  const handleSelectExpedienteSlot = (slot: SlotTurnoRef) => {
    setSelectedShiftDate(slot.data);
    setSelectedExtraId(slot.extraId);
    loadExpediente(slot.data, undefined, slot.extraId);
  };

  const handleGoCurrentShift = () => {
    const liveDate = computeLiveOperationalDate(config);
    setActiveShiftDate(liveDate);
    setSelectedShiftDate(liveDate);
    setSelectedExtraId(null);
    const cached = getCachedExpediente(cacheScope, liveDate, null);
    if (cached) {
      setExpedienteAtual(cached);
    }
    loadExpediente(null);
  };

  const handleHojeUpdated = (novoDetalhe: ExpedienteDetalheResponse) => {
    // Invalida qualquer requisição antiga (ex.: disparada por focus/visibility) para não sobrescrever a edição
    expReqIdRef.current += 1;
    setExpedienteAtual(novoDetalhe);
    setConfig(novoDetalhe.config);
    setActiveShiftDate(novoDetalhe.turnoInfo.operationalDate);
    setSelectedShiftDate(novoDetalhe.data);
    setSelectedExtraId(novoDetalhe.extraAtivo?._id ?? null);
    setCachedExpediente(
      cacheScope,
      novoDetalhe,
      !novoDetalhe.extraAtivo && novoDetalhe.data === novoDetalhe.turnoInfo.operationalDate
    );
    invalidateFinancialCaches(cacheScope);
    setRefreshTrigger((v) => v + 1);
  };

  const handleGlobalDataChanged = () => {
    invalidateFinancialCaches(cacheScope);
    loadExpediente(selectedShiftDate, undefined, selectedExtraId);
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
            onAuthLoaded={(nextAuth) => {
              setAuth(nextAuth);
              setCachedAuth(nextAuth);
            }}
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
            onSelectSlot={handleSelectExpedienteSlot}
            onGoCurrentShift={handleGoCurrentShift}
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

        {activeTab === 'admin' && isAdmin && (
          <AdminView
            config={config}
            onChanged={handleGlobalDataChanged}
            onNotify={notify}
          />
        )}
      </main>

      <BottomNav
        activeTab={activeTab}
        isAdmin={isAdmin}
        onChange={setActiveTab}
      />

      {accountModalOpen && (
        <AccountModal
          auth={auth}
          onClose={() => setAccountModalOpen(false)}
          onAuthLoaded={(nextAuth) => {
            setAuth(nextAuth);
            setCachedAuth(nextAuth);
          }}
          onAuthChanged={handleAuthChanged}
          onNotify={notify}
        />
      )}
    </div>
  );
}

export default App;
