/**
 * O "casco" do app (menu lateral, faixa de preços, chip de atualização, botão de depuração) muda SÓ na tela Ronda (`/dashboard-novo`).
 * Todas as outras rotas continuam IDÊNTICAS. Toda mudança de casco precisa passar por `emRonda(pathname)`: sem a condição de rota, nada muda.
 */
export const ROTA_RONDA = '/dashboard-novo';

/** Nome do evento de janela que a Ronda dispara para abrir o painel de depuração (o botão flutuante fica escondido nessa tela). */
export const EVENTO_ABRIR_DEPURACAO = 'app-open-debug-log';

/** @param {string | undefined | null} pathname */
export function emRonda(pathname) {
  return pathname === ROTA_RONDA;
}
