import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { scanAllAssets } from '@/lib/scanner';
import { toast } from '@/components/ui/use-toast';
import { logError } from '@/lib/logger';

/**
 * "Escanear agora": a MESMA ação do botão "Scan" do topo do app (`TopBar.jsx`) — chama `scanAllAssets` de `src/lib/scanner.js`
 * sem modificar nada e avisa o resultado por toast. Só o texto dos avisos é daqui. O motor não é tocado.
 */
export function useEscanearAgora() {
  const [escaneando, setEscaneando] = useState(false);
  const [progresso, setProgresso] = useState('');
  const queryClient = useQueryClient();

  const escanear = async () => {
    setEscaneando(true);
    setProgresso('Iniciando…');
    try {
      const resultado = await scanAllAssets((atual, total, simbolo) => setProgresso(`${simbolo} (${atual}/${total})`));
      if (resultado?.skipped) {
        toast({
          title: 'Scan não executado',
          description: 'Outra varredura já estava em andamento (provavelmente o cron agendado). Tente de novo em alguns instantes.',
        });
      } else {
        const falhas = resultado?.results?.filter((r) => !r.success).length || 0;
        toast({
          title: 'Scan concluído',
          description: falhas > 0
            ? `${resultado.total} ativo(s) verificados, ${falhas} com erro — veja o Debug Log.`
            : `${resultado?.total ?? 0} ativo(s) verificados com sucesso.`,
          variant: falhas > 0 ? 'destructive' : 'default',
        });
      }
      queryClient.invalidateQueries();
    } catch (err) {
      logError('DashboardNovo', 'Falha ao escanear agora', { error: err?.message });
      toast({ title: 'Erro no scan', description: err?.message || 'Falha inesperada — veja o Debug Log.', variant: 'destructive' });
    } finally {
      setEscaneando(false);
      setProgresso('');
    }
  };

  return { escanear, escaneando, progresso };
}
