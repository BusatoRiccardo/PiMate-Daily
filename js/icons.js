// Icone SVG originali (24×24, tratto 1.8) in stile lineare.
const P = {
  oggi: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle cx="12" cy="15.2" r="1.7" fill="currentColor" stroke="none"/>',
  archivio: '<rect x="3" y="4" width="18" height="5" rx="1.6"/><path d="M5 9v9.4A1.6 1.6 0 0 0 6.6 20h10.8a1.6 1.6 0 0 0 1.6-1.6V9M10 13h4"/>',
  esplora: '<circle cx="12" cy="12" r="9"/><path d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z"/>',
  preferiti: '<path d="M12 3.6l2.55 5.2 5.75.84-4.16 4.05.98 5.72L12 16.72 6.88 19.4l.98-5.72L3.7 9.64l5.75-.84z"/>',
  preferitiPieno: '<path fill="currentColor" d="M12 3.6l2.55 5.2 5.75.84-4.16 4.05.98 5.72L12 16.72 6.88 19.4l.98-5.72L3.7 9.64l5.75-.84z"/>',
  glossario: '<path d="M3.5 5.6C6.2 4.4 9.2 4.6 12 6.6c2.8-2 5.8-2.2 8.5-1v13.1c-2.7-1.1-5.7-.9-8.5 1.1-2.8-2-5.8-2.2-8.5-1.1z"/><path d="M12 6.6v13.2"/>',
  statistiche: '<path d="M4 20h16"/><rect x="5.5" y="11" width="3" height="6.5" rx="1"/><rect x="10.5" y="5.5" width="3" height="12" rx="1"/><rect x="15.5" y="13.5" width="3" height="4" rx="1"/>',
  impostazioni: '<circle cx="12" cy="12" r="2.8"/><circle cx="12" cy="12" r="6.6"/><path d="M12 2.6v2.8M12 18.6v2.8M2.6 12h2.8M18.6 12h2.8M5.35 5.35l2 2M16.65 16.65l2 2M5.35 18.65l2-2M16.65 7.35l2-2"/>',
  condividi: '<path d="M12 3.5v11.5M8 7.5l4-4 4 4"/><path d="M7 10.5H6A1.5 1.5 0 0 0 4.5 12v7A1.5 1.5 0 0 0 6 20.5h12a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5h-1"/>',
  lettura: '<path d="M4 9V5.6A1.6 1.6 0 0 1 5.6 4H9M15 4h3.4A1.6 1.6 0 0 1 20 5.6V9M20 15v3.4a1.6 1.6 0 0 1-1.6 1.6H15M9 20H5.6A1.6 1.6 0 0 1 4 18.4V15"/>',
  cerca: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="M15.6 15.6l4.6 4.6"/>',
  avanti: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
  indietro: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
  giu: '<path d="M6 9.5l6 6 6-6"/>',
  lucchetto: '<rect x="5" y="10.5" width="14" height="10" rx="2.6"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5"/>',
  spunta: '<path d="M5 12.6l4.4 4.4L19 7.4"/>',
  spuntaCerchio: '<circle cx="12" cy="12" r="9"/><path d="M8 12.3l2.8 2.8L16.2 9.6"/>',
  chiudi: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  orologio: '<circle cx="12" cy="12" r="9"/><path d="M12 7.2V12l3.2 2"/>',
  fiamma: '<path d="M12 21c-3.8 0-6.4-2.6-6.4-6 0-3.3 2.3-5.2 3.6-7.6.3 1.9 1.3 3 2.4 3.4C11.3 7.7 12.6 5 15 3c-.3 2.8 3.4 5.6 3.4 10.8 0 4.2-2.6 7.2-6.4 7.2z"/>',
  campana: '<path d="M6 16.2V11a6 6 0 0 1 12 0v5.2l1.6 2H4.4z"/><path d="M10 20.6a2 2 0 0 0 4 0"/>',
  esporta: '<path d="M12 15V3.6M7.8 7.8L12 3.6l4.2 4.2"/><path d="M4.5 13.5v5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5v-5"/>',
  importa: '<path d="M12 3.6V15M7.8 10.8L12 15l4.2-4.2"/><path d="M4.5 13.5v5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5v-5"/>',
  cestino: '<path d="M4.5 6.5h15M9.5 6.5V4.6A1.1 1.1 0 0 1 10.6 3.5h2.8a1.1 1.1 0 0 1 1.1 1.1v1.9M6.5 6.5l.9 12.6A1.6 1.6 0 0 0 9 20.5h6a1.6 1.6 0 0 0 1.6-1.4l.9-12.6"/>',
  elenco: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.6" cy="6.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="4.6" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="4.6" cy="17.5" r="1.1" fill="currentColor" stroke="none"/>',
  calendario: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01"/>',
  filtro: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6h.01"/>',
  libro: '<path d="M5 4.5h11.5A2.5 2.5 0 0 1 19 7v12.5H7.5A2.5 2.5 0 0 1 5 17z"/><path d="M5 17a2.5 2.5 0 0 1 2.5-2.5H19"/>',
  livello: '<path d="M4 18.5h3.2v-4H4zM10.4 18.5h3.2V10h-3.2zM16.8 18.5H20v-13h-3.2z"/>',
  freccia: '<path d="M5 12h13.5M13 6.5l5.5 5.5-5.5 5.5"/>',
  telefono: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.6"/><path d="M10.5 18.6h3"/>',
  matita: '<path d="M4.5 19.5l1-4.2L15.7 5.1a1.9 1.9 0 0 1 2.7 0l.5.5a1.9 1.9 0 0 1 0 2.7L8.7 18.5z"/><path d="M13.8 7l3.2 3.2"/>',
  grafico: '<path d="M3.5 19.5h17M3.5 19.5v-15"/><path d="M5.5 16c3-7 5.5-9 8-6s4.5 1 6-4"/>'
};

export function icon(name, cls = '') {
  const body = P[name] || P.info;
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}
