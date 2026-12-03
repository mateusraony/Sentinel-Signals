import React from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import TickerBar from './TickerBar';
import DebugLogButton from './DebugLogButton';
import DbQuotaBanner from './DbQuotaBanner';
import LastUpdateChip from './LastUpdateChip';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useAutoScan } from '@/hooks/useAutoScan';
import { useQueryClient } from '@tanstack/react-query';
import { emRonda } from './cascoRonda';

function AutoScanRunner() {
  const queryClient = useQueryClient();
  useAutoScan({ queryClient });
  return null;
}

export default function AppLayout() {
  const location = useLocation();
  // Casco da tela Ronda (/dashboard-novo): menu com rótulos, sem faixa de preços e sem os elementos flutuantes. Fora dessa rota, nada muda.
  const naRonda = emRonda(location.pathname);
  return (
    <div className="min-h-screen bg-background relative" data-rota={naRonda ? 'inicio' : undefined}>
      <AutoScanRunner />
      <div className="relative z-10">
        <Sidebar />
        {/* Desktop: left padding for sidebar. Mobile: bottom padding for bottom nav */}
        <div className={naRonda ? 'md:pl-[76px] pb-16 md:pb-0' : 'md:pl-14 pb-16 md:pb-0'}>
          {!naRonda && <TickerBar />}
          <TopBar />
          <main className="p-4 lg:p-6">
            <DbQuotaBanner />
            {/* key={pathname} remounts the boundary on every route change,
                so a page's crash doesn't stay "stuck" showing the fallback
                after the user navigates away to a different, working page. */}
            <ErrorBoundary key={location.pathname}>
              <Outlet />
            </ErrorBoundary>
          </main>
        </div>
      </div>
      <DebugLogButton ocultarBotao={naRonda} />
      {!naRonda && <LastUpdateChip />}
    </div>
  );
}