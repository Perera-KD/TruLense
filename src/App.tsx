import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  type DataSourceMode,
  fetchCompanies,
  fetchCompanyEvidence,
  getCompanyById,
  listCompanies,
  submitEvidenceToBackend,
  type SubmitEvidencePayload,
} from './services/companyService';
import { handleCognitoCallback } from './services/authService';
import type { DemoCompany, EvidenceRecord } from './types/trulense';
import { Navbar, type ActiveScreen } from './components/Navbar';
import { BottomTabBar } from './components/BottomTabBar';
import { HomeSearchScreen } from './components/HomeSearchScreen';
import { CompanyProfileScreen } from './components/CompanyProfileScreen';
import { CompareScreen } from './components/CompareScreen';
import { Footer } from './components/Footer';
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
  const [loadedEvidenceKey, setLoadedEvidenceKey] = useState<string>('');
  const [isSubmissionModalOpen, setIsSubmissionModalOpen] = useState(false);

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
        if (session && typeof window !== 'undefined' && window.location.search) {
          window.history.replaceState(null, '', window.location.pathname + window.location.hash);
        }
      } catch (err) {
        if (active) {
          setSourceNotice(err instanceof Error ? err.message : 'Cognito sign-in failed.');
        }
        if (typeof window !== 'undefined' && window.location.search) {
          window.history.replaceState(null, '', window.location.pathname + window.location.hash);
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
  }, []);

  const loadEvidence = useCallback(async (company: DemoCompany, source: DataSourceMode) => {
    return fetchCompanyEvidence(company, source);
  }, []);

  useEffect(() => {
    let active = true;
    void loadEvidence(selectedCompany, dataSource).then((records) => {
      if (!active) return;
      setEvidenceRecords(records);
      setLoadedEvidenceKey(`${selectedCompany.id}:${dataSource}`);
    });
    return () => {
      active = false;
    };
  }, [selectedCompany, dataSource, loadEvidence]);

  const handleSelectCompany = (companyId: string) => {
    setSelectedCompanyId(companyId);
    setActiveScreen('profile');
  };

  const handleSubmitEvidence = async (payload: SubmitEvidencePayload) => {
    const result = await submitEvidenceToBackend(payload, dataSource);
    if (result.persistedToApi) {
      const refreshed = await fetchCompanies();
      setCompanies(refreshed.companies);
      setSelectedCompanyId(payload.companyId);
      const updatedCompany = getCompanyById(refreshed.companies, payload.companyId);
      const records = await loadEvidence(updatedCompany, refreshed.source);
      setEvidenceRecords(records);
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
        onClose={() => setIsSubmissionModalOpen(false)}
        onSubmitEvidence={handleSubmitEvidence}
      />
    </div>
  );
}

export default App;
