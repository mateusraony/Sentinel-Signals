import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Coins, Bell, ScrollText, Zap, Target, BookOpen, Code2, Bot, FileText, Trash2, FilterX, Loader2, ArrowLeftRight, SlidersHorizontal, FlaskConical, ClipboardCheck, MoreHorizontal } from 'lucide-react';
import { backend } from '@/api/entities';
import { logError } from '@/lib/logger';
import { useAllMonitoredAssets } from '@/hooks/useAllMonitoredAssets';
import { SCAN_CADENCE_MS } from '@/lib/pollingIntervals';
import DataHealthChip from '@/components/layout/DataHealthChip';
import { toast } from '@/components/ui/use-toast';
import { emRonda } from './cascoRonda';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import {
  AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogFooter,
  AlertDialogTitle, AlertDialogDescription, AlertDialogAction, AlertDialogCancel,
} from '@/components/ui/alert-dialog';

const NAV_ITEMS = [
  { path: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { path: '/trades', icon: Target, label: 'Trades' },
  { path: '/history', icon: BookOpen, label: 'Histórico' },
  { path: '/verification', icon: ClipboardCheck, label: 'Verificação' },
  { path: '/assets', icon: Coins, label: 'Ativos' },
  { path: '/alerts', icon: Bell, label: 'Alertas' },
  { path: '/logs', icon: ScrollText, label: 'Logs' },
  { path: '/pine', icon: Code2, label: 'Pine Script' },
  { path: '/backtest', icon: FlaskConical, label: 'Backtest' },
  { path: '/settings', icon: SlidersHorizontal, label: 'Ajustes' },
  { path: '/reviewer', icon: Bot, label: 'Revisor' },
  { path: '/monthly-report', icon: FileText, label: 'Relatório' },
];

// Achado M-10 do Raio-X de UI/UX: os 12 itens de NAV_ITEMS na barra
// mobile (64px, sem padding) davam ~32,5px de alvo de toque em telas de
// ~390px. Só estes 5 (rotas de monitoramento/ação do dia a dia) ficam
// sempre visíveis na barra — o resto vai pro botão "Mais" (bottom
// sheet), o que dobra o alvo de toque pra ~65px sem remover nenhuma rota.
const CORE_MOBILE_PATHS = ['/', '/trades', '/assets', '/alerts', '/history'];

// Desktop sidebar (icon-only, left). `rotulos` (só na tela Ronda, `/dashboard-novo`): faixa de 76 px com o NOME de cada tela escrito sob o
// ícone. Fora dessa rota o menu é exatamente o de antes (só ícones, 56 px).
function DesktopSidebar({ rotulos = false }) {
  const location = useLocation();
  const [hovered, setHovered] = useState(null);

  return (
    <aside
      className={`hidden md:flex fixed left-0 top-0 h-full ${rotulos ? 'w-[76px]' : 'w-14'} flex-col items-center z-40`}
      style={{
        background: 'rgba(18, 17, 15, 0.75)',
        borderRight: '1px solid rgba(255,255,255,0.04)',
      }}
    >
      {/* Logo */}
      <div className="w-full flex justify-center py-4 mb-2">
        <div
          className="w-8 h-8 rounded-md flex items-center justify-center"
          style={{
            background: 'linear-gradient(135deg, rgba(93,181,134,0.18), rgba(0,180,255,0.08))',
            border: '1px solid rgba(93,181,134,0.22)',
            boxShadow: 'none',
          }}
        >
          <Zap className="w-3.5 h-3.5" style={{ color: '#5db586' }} />
        </div>
      </div>

      <div className="w-6 mb-3" style={{ height: 1, background: 'rgba(255,255,255,0.05)' }} />

      <nav className={`flex flex-col items-center gap-1 flex-1 w-full px-2${rotulos ? ' min-h-0 overflow-y-auto' : ''}`} aria-label={rotulos ? 'Telas do app' : undefined}>
        {NAV_ITEMS.map(item => {
          const isActive = location.pathname === item.path;
          return (
            <div key={item.path} className="relative w-full group">
              <Link
                to={item.path}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                className={`flex items-center justify-center w-full ${rotulos ? 'flex-col gap-0.5 h-[50px] shrink-0' : 'h-10'} rounded-lg transition-all duration-200 relative`}
                style={{
                  background: isActive ? 'rgba(93,181,134,0.07)' : hovered === item.path ? 'rgba(255,255,255,0.04)' : 'transparent',
                  border: isActive ? '1px solid rgba(93,181,134,0.15)' : '1px solid transparent',
                }}
                onMouseEnter={() => setHovered(item.path)}
                onMouseLeave={() => setHovered(null)}
              >
                {isActive && (
                  <span className="absolute left-0 top-1/2 -translate-y-1/2 rounded-r-full"
                    style={{ width: 2, height: 18, background: '#5db586', boxShadow: 'none' }}
                  />
                )}
                <item.icon
                  className="w-[18px] h-[18px]"
                  style={{
                    color: isActive ? '#5db586' : hovered === item.path ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.28)',
                    transition: 'color 0.18s, filter 0.18s',
                  }}
                />
                {rotulos && (
                  <span className="text-[11px] leading-none" style={{ color: isActive ? '#5db586' : 'rgba(255,255,255,0.78)' }}>{item.label}</span>
                )}
              </Link>
              {/* Tooltip */}
              <span className={`pointer-events-none absolute left-full ml-3 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md text-xs font-mono whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 z-50${rotulos ? ' hidden' : ''}`}
                style={{ background: 'rgba(16,16,14,0.95)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.75)', boxShadow: '0 4px 16px rgba(0,0,0,0.4)' }}
              >{item.label}</span>
            </div>
          );
        })}
      </nav>

      {/* Quick Actions */}
      <div className="flex flex-col gap-1 w-full px-2 pb-2">
        <div className="w-6 mb-1" style={{ height: 1, background: 'rgba(255,255,255,0.05)' }} />
        <QuickToggleButton />
        <QuickActionButton title="Redefinir Filtros" onClick={() => window.dispatchEvent(new CustomEvent('app-reset-filters'))}>
          <FilterX className="w-[18px] h-[18px]" />
        </QuickActionButton>
        <ClearLogsButton />
      </div>

      {/* Saúde dos dados (item 277): antes um ponto verde pulsando sempre,
          mesmo com o scan parado. Agora a mesma leitura do chip do Dashboard. */}
      <div className="pb-4">
        <SidebarHealthDot />
      </div>
    </aside>
  );
}

function SidebarHealthDot() {
  // Com polling na cadência do scan (o dado só muda a cada scan, ~5 min): o
  // ponto mostra a idade do último scan, que precisa renovar. O TanStack não
  // faz polling com a aba em segundo plano.
  const { data: assets = [], isLoading, isError } = useAllMonitoredAssets({ refetchInterval: SCAN_CADENCE_MS });
  return <DataHealthChip variant="dot" assets={assets} isLoading={isLoading} isError={isError} />;
}

function QuickToggleButton() {
  const location = useLocation();
  const navigate = useNavigate();
  const isDashboard = location.pathname === '/';
  const target = isDashboard ? '/trades' : '/';
  const label = isDashboard ? 'Trades' : 'Dashboard';
  return (
    <div className="relative w-full group">
      <button
        onClick={() => navigate(target)}
        aria-label={`Ir para ${label}`}
        className="flex items-center justify-center w-full h-10 rounded-lg transition-all duration-200"
        style={{ background: 'rgba(141,180,226,0.06)', border: '1px solid rgba(141,180,226,0.12)' }}
      >
        <ArrowLeftRight className="w-[18px] h-[18px]" style={{ color: '#8db4e2' }} />
      </button>
      <span className="pointer-events-none absolute left-full ml-3 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md text-xs font-mono whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 z-50"
        style={{ background: 'rgba(16,16,14,0.95)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.75)' }}>
        Ir para {label}
      </span>
    </div>
  );
}

function QuickActionButton({ title, onClick, children }) {
  return (
    <div className="relative w-full group">
      <button
        onClick={onClick}
        aria-label={title}
        className="flex items-center justify-center w-full h-10 rounded-lg transition-all duration-200"
        style={{ background: 'transparent', border: '1px solid transparent' }}
        onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.04)'; e.currentTarget.style.border = '1px solid rgba(255,255,255,0.06)'; }}
        onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.border = '1px solid transparent'; }}
      >
        <span style={{ color: 'rgba(255,255,255,0.28)' }}>{children}</span>
      </button>
      <span className="pointer-events-none absolute left-full ml-3 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md text-xs font-mono whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 z-50"
        style={{ background: 'rgba(16,16,14,0.95)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.75)' }}>
        {title}
      </span>
    </div>
  );
}

function ClearLogsButton() {
  const [clearing, setClearing] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const doClear = async () => {
    setClearing(true);
    try {
      await backend.entities.SystemLog.deleteMany({});
    } catch (e) {
      logError('Sidebar', 'Falha ao limpar logs', { error: e.message });
      toast({ title: 'Erro ao limpar logs', description: e.message || 'Não foi possível limpar os logs — verifique sua conexão e tente de novo.', variant: 'destructive' });
    } finally {
      setClearing(false);
    }
  };
  return (
    <div className="relative w-full group">
      <button
        onClick={() => setConfirmingClear(true)}
        disabled={clearing}
        aria-label="Limpar Logs"
        className="flex items-center justify-center w-full h-10 rounded-lg transition-all duration-200"
        style={{ background: 'transparent', border: '1px solid transparent' }}
        onMouseEnter={(e) => { if (!clearing) { e.currentTarget.style.background = 'rgba(221,154,74,0.06)'; e.currentTarget.style.border = '1px solid rgba(221,154,74,0.12)'; } }}
        onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.border = '1px solid transparent'; }}
      >
        {clearing
          ? <Loader2 className="w-[18px] h-[18px] animate-spin" style={{ color: '#dd9a4a' }} />
          : <Trash2 className="w-[18px] h-[18px]" style={{ color: 'rgba(255,255,255,0.28)' }} />}
      </button>
      <span className="pointer-events-none absolute left-full ml-3 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md text-xs font-mono whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 z-50"
        style={{ background: 'rgba(16,16,14,0.95)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.75)' }}>
        Limpar Logs
      </span>

      {/* Achado da varredura pós-Raio-X, Round 2 (2026-09-27): confirm()
          nativo quebrava o tema escuro — migrado pro AlertDialog já
          existente e nunca usado. Texto agora diz que é apagar irrestrito
          (deleteMany({}), sem filtro) e que não afeta trading. */}
      <AlertDialog open={confirmingClear} onOpenChange={setConfirmingClear}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Limpar todos os logs?</AlertDialogTitle>
            <AlertDialogDescription>
              Limpar TODOS os logs do sistema? Isso apaga permanentemente todo o SystemLog (não
              afeta ativos, sinais ou operações de trading) — não há como desfazer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction destructive onClick={doClear}>Limpar logs</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// Mobile bottom nav. `rotulos` (só na tela Ronda): o nome de cada tela escrito sob o ícone, na própria barra de 64 px.
function MobileBottomNav({ rotulos = false }) {
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const coreItems = NAV_ITEMS.filter(item => CORE_MOBILE_PATHS.includes(item.path));
  const moreItems = NAV_ITEMS.filter(item => !CORE_MOBILE_PATHS.includes(item.path));
  const isMoreActive = moreItems.some(item => item.path === location.pathname);

  // Achado do Codex review no PR #436: o sheet só podia ser aberto a
  // partir da barra mobile (`md:hidden`), mas nada o fechava se a
  // viewport cruzasse o breakpoint desktop enquanto ele já estava
  // aberto (ex.: rotação de tela) — o overlay full-screen do Radix não
  // tinha `md:hidden` (só o conteúdo tinha), deixando a UI desktop
  // inerte atrás de um overlay sem controles visíveis. Fecha o sheet
  // automaticamente ao cruzar o breakpoint, em vez de depender de CSS
  // pra escondê-lo parcialmente.
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const handleChange = () => { if (mq.matches) setMoreOpen(false); };
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  return (
    <>
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around h-16"
        style={{
          // Na Ronda a barra é OPACA (o texto da página não pode aparecer por baixo dela) e ganha uma borda superior clara; nas outras rotas, a de sempre.
          background: rotulos ? 'rgb(24, 23, 21)' : 'rgba(18, 17, 15, 0.92)',

          borderTop: rotulos ? '1px solid rgba(255,255,255,0.22)' : '1px solid rgba(255,255,255,0.06)',
        }}
      >
        {coreItems.map(item => {
          const isActive = location.pathname === item.path;
          return (
            <Link
              key={item.path}
              to={item.path}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`flex items-center justify-center ${rotulos ? 'flex-col gap-1 ' : ''}flex-1 h-full transition-all duration-200 relative`}
            >
              {isActive && (
                <span
                  className="absolute top-0 left-1/2 -translate-x-1/2 rounded-b-full"
                  style={{ width: 24, height: 2, background: '#5db586', boxShadow: 'none' }}
                />
              )}
              <item.icon
                className="w-[22px] h-[22px]"
                style={{
                  color: isActive ? '#5db586' : 'rgba(255,255,255,0.55)',
                  transition: 'color 0.18s, filter 0.18s',
                }}
              />
              {rotulos && <span className="text-[11px] leading-none" style={{ color: isActive ? '#5db586' : 'rgba(255,255,255,0.78)' }}>{item.label}</span>}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-label="Mais opções de navegação"
          aria-current={isMoreActive ? 'page' : undefined}
          className={`flex items-center justify-center ${rotulos ? 'flex-col gap-1 ' : ''}flex-1 h-full transition-all duration-200 relative`}
        >
          <MoreHorizontal
            className="w-[22px] h-[22px]"
            style={{
              color: isMoreActive ? '#5db586' : 'rgba(255,255,255,0.55)',
              transition: 'color 0.18s, filter 0.18s',
            }}
          />
          {rotulos && <span className="text-[11px] leading-none" style={{ color: isMoreActive ? '#5db586' : 'rgba(255,255,255,0.78)' }}>Mais</span>}
        </button>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent
          side="bottom"
          className="p-0"
          style={{ background: 'rgba(20,19,17,0.97)', border: '1px solid rgba(255,255,255,0.07)' }}
        >
          <SheetHeader className="px-5 py-4 text-left" style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
            <SheetTitle className="font-bold text-base text-foreground">Mais opções</SheetTitle>
          </SheetHeader>
          <div className="grid grid-cols-4 gap-2 p-4">
            {moreItems.map(item => {
              const isActive = location.pathname === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  aria-label={item.label}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => setMoreOpen(false)}
                  className="flex flex-col items-center justify-center gap-1.5 py-3 rounded-lg transition-all duration-200"
                  style={{ background: isActive ? 'rgba(93,181,134,0.07)' : 'transparent' }}
                >
                  <item.icon
                    className="w-[22px] h-[22px]"
                    style={{
                      color: isActive ? '#5db586' : 'rgba(255,255,255,0.5)',
                    }}
                  />
                  <span className="text-9px font-mono text-center leading-tight" style={{ color: isActive ? '#5db586' : 'rgba(255,255,255,0.5)' }}>
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

export default function Sidebar() {
  const location = useLocation();
  const rotulos = emRonda(location.pathname);
  return (
    <>
      <DesktopSidebar rotulos={rotulos} />
      <MobileBottomNav rotulos={rotulos} />
    </>
  );
}