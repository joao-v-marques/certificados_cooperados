/**
 * Download de arquivo gerado pela API (PDF, zip) sem sair da página.
 *
 * Por que fetch + blob, e não um <a href> direto para o endpoint: quando a API
 * recusa (ano inválido, carta não preenchida), a resposta é um ApiError em JSON.
 * Com um link comum o navegador abriria esse JSON numa aba; aqui a recusa volta
 * para quem chamou, que decide onde mostrar a mensagem (toast na página,
 * rodapé do modal quando há um <dialog> aberto por cima do toast).
 *
 * Uso:
 *   import {downloadFile} from "../utils/download.js";
 *   const result = await downloadFile(url, "arquivo.pdf");
 *   if (!result) return;                // sessão caiu, a navegação para o login já saiu
 *   if (!result.ok) notifyError(result.message);
 */

// O object URL segura o arquivo inteiro na memória da aba. Revogado logo após o
// clique o download pode nem começar em alguns navegadores; um respiro resolve.
const REVOKE_DELAY_MS = 10_000;

/**
 * Nome do arquivo do Content-Disposition. Prefere o filename* (RFC 5987, UTF-8),
 * que é o que preserva acento; cai para o filename simples e, por último, para o
 * nome de reserva de quem chamou.
 */
export function filenameFromDisposition(header, fallback) {
    if (!header) return fallback;

    const encoded = /filename\*\s*=\s*([^']*)'[^']*'([^;]+)/i.exec(header);
    if (encoded) {
        try {
            return decodeURIComponent(encoded[2].trim().replace(/^"|"$/g, ""));
        } catch {
            // Codificação quebrada: segue para o filename simples
        }
    }

    const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(header);
    return plain ? plain[1].trim() : fallback;
}

/**
 * Baixa o arquivo. Devolve {ok: true}, {ok: false, status, message} — com a
 * mensagem do ApiError quando houver — ou `null` quando a sessão caiu e a
 * navegação para o login já foi disparada.
 */
export async function downloadFile(url, fallbackName) {
    const response = await fetch(url, {credentials: "same-origin"});

    if (response.status === 401) {
        window.location.href = "login";
        return null;
    }

    if (!response.ok) {
        const body = await response.json().catch(() => null);
        return {ok: false, status: response.status, message: body?.message ?? null};
    }

    const blob = await response.blob();
    const filename = filenameFromDisposition(response.headers.get("Content-Disposition"), fallbackName);

    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    link.hidden = true;

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(objectUrl), REVOKE_DELAY_MS);

    return {ok: true};
}
