import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  type DataSourceMode,
  fetchCompanies,
  fetchCompanyAnalysis,
  fetchCompanyEvidence,
  fetchCompanyScore,
  getCompanyById,
  listCompanies,
  submitEvidenceToBackend,
  type SubmitEvidencePayload,
} from './services/companyService';
import {
  AUTH_STATE_CHANGE_EVENT,
  buildCognitoAuthorizeUrl,
  clearAuthToken,
  ensureValidAccessToken,
  getAuthSessionSummary,
  getAuthToken,
  handleCognitoCallback,
  hasPendingCognitoCallback,
  hasStoredSession,
  isCognitoConfigured,
} from './services/authService';
import type { CompanyScoreResponse, DemoCompany, EvidenceRecord } from './types/trulense';
import { Navbar, type ActiveScreen } from './components/Navbar';
import { BottomTabBar } from './components/BottomTabBar';
import { HomeSearchScreen } from './components/HomeSearchScreen';
import {
  type CompanyAnalysisState,
  CompanyProfileScreen,
} from './components/CompanyProfileScreen';
import { CompareScreen } from './components/CompareScreen';
import { Footer } from './components/Footer';
import { ModerationQueueScreen } from './components/ModerationQueueScreen';
import { SubmissionModal } from './components/SubmissionModal';
import { ErrorBoundary } from './components/ErrorBoundary';

export function App() {
  const initialCompanies = useMemo(() => listCompanies(), []);
  const [companies, setCompanies] = useState<DemoCompany[]>(initialCompanies);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>(initialCompanies[0].id);
  const [activeScreen, setActiveScreen] = useState<ActiveScreen>('search');
  const [dataSource, setDataSource] = useState<DataSourceMode>('demo');
  const [sourceNotice, setSourceNotice] = useState<string | null>(null);
  const [evidenceRecords, setEvidenceRecords] = useState<EvidenceRecord[]>([]);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const [apiScore, setApiScore] = useState<CompanyScoreResponse | null>(null);
  const [analysisState, setAnalysisState] = useState<CompanyAnalysisState>({
    status: 'idle',
    data: null,
  });
  const [loadedEvidenceKey, setLoadedEvidenceKey] = useState<string>('');
  const [isSubmissionModalOpen, setIsSubmissionModalOpen] = useState(false);
  const cognitoEnabled = isCognitoConfigured();
  const [authSummary, setAuthSummary] = useState(() => getAuthSessionSummary());
  const [isAuthInitializing, setIsAuthInitializing] = useState<boolean>(
    () =>
      cognitoEnabled &&
      (hasPendingCognitoCallback() || (!getAuthToken() && hasStoredSession())),
  );
  const isAuthenticated = Boolean(authSummary);
  const isModerator = authSummary?.isModerator ?? false;

  const syncAuthState = useCallback(() => {
    setAuthSummary(getAuthSessionSummary());
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleAuthChange = () => syncAuthState();
    window.addEventListener(AUTH_STATE_CHANGE_EVENT, handleAuthChange);
    window.addEventListener('storage', handleAuthChange);
    window.addEventListener('focus', handleAuthChange);
    return () => {
      window.removeEventListener(AUTH_STATE_CHANGE_EVENT, handleAuthChange);
      window.removeEventListener('storage', handleAuthChange);
      window.removeEventListener('focus', handleAuthChange);
    };
  }, [syncAuthState]);

  const selectedCompany = useMemo(
    () => getCompanyById(companies, selectedCompanyId),
    [companies, selectedCompanyId],
  );

  const evidenceKey = `${selectedCompany.id}:${dataSource}`;
  const isLoadingEvidence = dataSource === 'api' && loadedEvidenceKey !== evidenceKey;

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const session = await handleCognitoCallback();
        if (active && session) {
          syncAuthState();
        } else if (cognitoEnabled && !getAuthToken() && hasStoredSession()) {
          await ensureValidAccessToken();
          if (active) syncAuthState();
        }
        if (session && typeof window !== 'undefined' && window.location.search) {
          window.history.replaceState(null, '', window.location.pathname + window.location.hash);
        }
      } catch (err) {
        if (active) {
          setSourceNotice(err instanceof Error ? err.message : 'Cognito sign-in failed.');
          syncAuthState();
        }
        if (typeof window !== 'undefined' && window.location.search) {
          window.history.replaceState(null, '', window.location.pathname + window.location.hash);
        }
      } finally {
        if (active) {
          setIsAuthInitializing(false);
        }
      }

      const result = await fetchCompanies();
      if (!active) return;
      setCompanies(result.companies);
      setDataSource(result.source);
      if (result.notice) {
        setSourceNotice(result.notice);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [cognitoEnabled, syncAuthState]);

  const loadCompanyDetails = useCallback(async (company: DemoCompany, source: DataSourceMode) => {
    const [evidenceRes, scoreRes, analysisRes] = await Promise.allSettled([
      fetchCompanyEvidence(company, source),
      fetchCompanyScore(company.id, source),
      fetchCompanyAnalysis(company.id, source),
    ]);

    return {
      records: evidenceRes.status === 'fulfilled' ? evidenceRes.value : [],
      evidenceErr:
        evidenceRes.status === 'rejected'
          ? evidenceRes.reason instanceof Error
            ? evidenceRes.reason.message
            : 'Unable to load evidence.'
          : null,
      score: scoreRes.status === 'fulfilled' ? scoreRes.value : null,
      analysis:
        analysisRes.status === 'fulfilled'
          ? { status: 'loaded' as const, data: analysisRes.value }
          : {
              status: 'error' as const,
              data: null,
              error:
                analysisRes.reason instanceof Error
                  ? analysisRes.reason.message
                  : 'AI analysis unavailable.',
            },
    };
  }, []);

  useEffect(() => {
    let active = true;
    void loadCompanyDetails(selectedCompany, dataSource).then((details) => {
      if (!active) return;
      setEvidenceRecords(details.records);
      setEvidenceError(details.evidenceErr);
      setApiScore(details.score);
      setAnalysisState(details.analysis);
      setLoadedEvidenceKey(`${selectedCompany.id}:${dataSource}`);
    });
    return () => {
      active = false;
    };
  }, [selectedCompany, dataSource, loadCompanyDetails]);

  const effectiveAnalysisState: CompanyAnalysisState = isLoadingEvidence
    ? { status: 'loading', data: null }
    : analysisState;

  const handleSelectCompany = (companyId: string) => {
    setSelectedCompanyId(companyId);
    setActiveScreen('profile');
  };

  const handleSignIn = async (screenHint: 'login' | 'signup' = 'login') => {
    const url = await buildCognitoAuthorizeUrl(screenHint);
    if (url && typeof window !== 'undefined') {
      window.location.assign(url);
    }
  };

  const handleSignOut = () => {
    clearAuthToken();
    syncAuthState();
  };

  const handleSubmitEvidence = async (payload: SubmitEvidencePayload) => {
    const result = await submitEvidenceToBackend(payload, dataSource);
    if (result.persistedToApi) {
      const refreshed = await fetchCompanies();
      setCompanies(refreshed.companies);
      setDataSource(refreshed.source);
      setSelectedCompanyId(payload.companyId);
      const updatedCompany = getCompanyById(refreshed.companies, payload.companyId);
      const details = await loadCompanyDetails(updatedCompany, refreshed.source);
      setEvidenceRecords(details.records);
      setEvidenceError(details.evidenceErr);
      setApiScore(details.score);
      setAnalysisState(details.analysis);
      setLoadedEvidenceKey(`${updatedCompany.id}:${refreshed.source}`);
    }
    return result;
  };

  return (
    <div id="top" className="flex min-h-screen flex-col bg-[#F1F5F9] text-[#0F172A]">
      <Navbar
        activeScreen={activeScreen}
        onNavigate={setActiveScreen}
        onOpenSubmissionModal={() => setIsSubmissionModalOpen(true)}
        dataSource={dataSource}
        cognitoEnabled={cognitoEnabled}
        isAuthInitializing={isAuthInitializing}
        isAuthenticated={isAuthenticated}
        isModerator={isModerator}
        userLabel={authSummary?.label ?? null}
        onSignIn={() => void handleSignIn('login')}
        onSignOut={handleSignOut}
      />

      {sourceNotice && (
        <div
          role="status"
          className="mx-auto mt-3 max-w-[1440px] px-4 sm:px-6"
        >
          <p className="border-l-2 border-[#D97706] bg-[#F4F6F9] px-3 py-1.5 text-xs text-[#0F172A]">
            {sourceNotice}
          </p>
        </div>
      )}

      <main className="flex-1">
        <ErrorBoundary>
          {activeScreen === 'search' && (
            <HomeSearchScreen
              companies={companies}
              onSelectCompany={handleSelectCompany}
              onOpenCompare={() => setActiveScreen('compare')}
              onOpenSubmissionModal={() => setIsSubmissionModalOpen(true)}
            />
          )}

          {activeScreen === 'profile' && (
            <CompanyProfileScreen
              company={selectedCompany}
              evidenceRecords={evidenceRecords}
              isLoading={isLoadingEvidence}
              dataSource={dataSource}
              apiScore={apiScore}
              analysisState={effectiveAnalysisState}
              evidenceError={evidenceError}
              onOpenCompare={() => setActiveScreen('compare')}
              onOpenSubmissionModal={() => setIsSubmissionModalOpen(true)}
            />
          )}

          {activeScreen === 'compare' && (
            <CompareScreen
              companies={companies}
              initialLeftId={selectedCompany.id}
              onOpenCompanyProfile={handleSelectCompany}
            />
          )}

          {activeScreen === 'moderation' && (
            <ModerationQueueScreen
              dataSource={dataSource}
              isModerator={isModerator}
              onModerationCompleted={(updated) => {
                void fetchCompanies().then((refreshed) => {
                  setCompanies(refreshed.companies);
                  setDataSource(refreshed.source);
                  if (updated.companyId === selectedCompany.id) {
                    const updatedCompany = getCompanyById(refreshed.companies, selectedCompany.id);
                    void loadCompanyDetails(updatedCompany, refreshed.source).then((details) => {
                      setEvidenceRecords(details.records);
                      setEvidenceError(details.evidenceErr);
                      setApiScore(details.score);
                      setAnalysisState(details.analysis);
                      setLoadedEvidenceKey(`${updatedCompany.id}:${refreshed.source}`);
                    });
                  }
                });
              }}
            />
          )}
        </ErrorBoundary>
      </main>

      <Footer />

      <BottomTabBar
        activeScreen={activeScreen}
        onNavigate={setActiveScreen}
        onOpenSubmissionModal={() => setIsSubmissionModalOpen(true)}
      />

      <SubmissionModal
        isOpen={isSubmissionModalOpen}
        companies={companies}
        defaultCompanyId={selectedCompany.id}
        cognitoEnabled={cognitoEnabled}
        isAuthenticated={isAuthenticated}
        onSignIn={() => void handleSignIn()}
        onClose={() => setIsSubmissionModalOpen(false)}
        onSubmitEvidence={handleSubmitEvidence}
      />
    </div>
  );
}

export default App;
