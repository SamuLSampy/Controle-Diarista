import { parseDateStr } from '../../shared/dates';
import type {
  ExportacaoDiaDTO,
  ExportacaoFolhaResponse,
  ResumoPeriodoDTO,
} from '../../shared/types';
import { formatBRL } from './format';

export interface ExportacaoOptions {
  incluirCaminhoes?: boolean;
}

const BRL_NUM_FMT = '"R$ "#,##0.00';

function formatDateBRFull(dateStr: string): string {
  const { year, month, day } = parseDateStr(dateStr);
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
}

function formatDateTimeBR(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '-';
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function sanitizeLabel(text: string): string {
  return text.replace(/•/g, '|').replace(/→/g, 'as').replace(/—/g, '-');
}

function formatDayStatusLabel(dia: ExportacaoDiaDTO): string {
  if (dia.status === 'trabalhado') return 'Presente';
  if (dia.status === 'falta') return 'Falta';
  if (dia.status === 'folga') return 'Folga / Desativado';
  if (dia.ehFolgaFixa) return 'Folga Fixa';
  return 'Sem registro';
}

function formatCurrencyColumns(
  ws: Record<string, unknown>,
  colIndices: number[],
  startRow: number,
  endRow: number,
  encodeCell: (cell: { r: number; c: number }) => string
): void {
  for (let r = startRow; r <= endRow; r += 1) {
    for (const c of colIndices) {
      const ref = encodeCell({ r, c });
      const cell = ws[ref] as { t?: string; z?: string } | undefined;
      if (cell && cell.t === 'n') {
        cell.z = BRL_NUM_FMT;
      }
    }
  }
}

export function buildExportFilename(
  periodo: ResumoPeriodoDTO,
  ext: 'xlsx' | 'pdf'
): string {
  if (periodo.modo === 'calendario') {
    return `mes_${periodo.inicio.slice(0, 7)}.${ext}`;
  }
  return `folha_${periodo.inicio}_a_${periodo.fim}.${ext}`;
}

export async function buildExcelWorkbook(
  dados: ExportacaoFolhaResponse,
  options: ExportacaoOptions = {}
) {
  const incluirCaminhoes = options.incluirCaminhoes ?? true;
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  const { periodo, config, usuario, dias, caminhoes } = dados;

  const comissoesDetalhe =
    periodo.detalhePorValor.length > 0
      ? periodo.detalhePorValor
          .map((d) => `${d.quantidade}x ${formatBRL(d.valor)}`)
          .join(' | ')
      : 'Nenhum caminhão';

  const presenteismoDetalhe =
    periodo.totalPresenteismoEmAndamento > 0
      ? `${formatBRL(periodo.totalPresenteismoConfirmado)} conf. + ${formatBRL(periodo.totalPresenteismoEmAndamento)} em aberto`
      : 'Confirmado';

  // Aba 1: Resumo da Folha
  const resumoRows: (string | number)[][] = [
    ['Campo', 'Valor'],
    ['Colaborador', usuario?.nome || 'Conta Local'],
    ['E-mail', usuario?.email || '-'],
    [
      'Turno',
      `${config.nomeTurno || 'Expediente Padrão'} (${config.horarioInicioExpediente} as ${config.horarioFimExpediente})`,
    ],
    [
      'Período',
      `${sanitizeLabel(periodo.label)} (${formatDateBRFull(periodo.inicio)} a ${formatDateBRFull(periodo.fim)})`,
    ],
    [
      'Tipo de Folha',
      periodo.modo === 'calendario'
        ? 'Mês Civil'
        : config.tipoFechamentoFolha === 'semanal'
          ? 'Folha Semanal'
          : 'Ciclo Mensal',
    ],
    [
      'Data de Fechamento',
      periodo.dataFechamento ? formatDateBRFull(periodo.dataFechamento) : '-',
    ],
    ['Dias Trabalhados', periodo.diasTrabalhados],
    ['Faltas', periodo.diasFalta],
    ['Folgas / Dias Desativados', periodo.diasDesativados],
    ['Diárias Fixas (R$)', periodo.totalDiarias],
    ['Presenteísmo (R$)', periodo.totalPresenteismo],
    ['Situação Presenteísmo', presenteismoDetalhe],
    ['Total de Caminhões', periodo.totalCaminhoes],
    ['Comissões (R$)', periodo.totalComissoes],
    ['Detalhamento Comissões', comissoesDetalhe],
    ['TOTAL GERAL A RECEBER (R$)', periodo.totalGeral],
    ['Gerado em', formatDateTimeBR(dados.geradoEm)],
  ];

  const wsResumo = XLSX.utils.aoa_to_sheet(resumoRows);
  wsResumo['!cols'] = [{ wch: 30 }, { wch: 46 }];
  for (const rowIdx of [10, 11, 14, 16]) {
    const ref = XLSX.utils.encode_cell({ r: rowIdx, c: 1 });
    const cell = wsResumo[ref] as { t?: string; z?: string } | undefined;
    if (cell && cell.t === 'n') {
      cell.z = BRL_NUM_FMT;
    }
  }
  XLSX.utils.book_append_sheet(wb, wsResumo, 'Resumo');

  // Aba 2: Diário
  const diarioRows: (string | number)[][] = [
    [
      'Data',
      'Dia',
      'Status',
      'Diária (R$)',
      'Presenteísmo (R$)',
      'Caminhões',
      'Comissões (R$)',
      'Total Dia (R$)',
      'Observações',
    ],
    ...dias.map((d) => [
      formatDateBRFull(d.data),
      d.diaSemanaLabel,
      `${formatDayStatusLabel(d)}${d.ehFechamentoFolha ? ' (Fechamento)' : ''}`,
      d.diariaBase,
      d.presenteismoDia,
      d.quantidadeCaminhoes,
      d.totalComissoes,
      d.totalDia,
      d.observacoes || '-',
    ]),
    [
      'TOTAL',
      '',
      `${periodo.diasTrabalhados} trab. | ${periodo.diasFalta} falta(s) | ${periodo.diasDesativados} folga(s)`,
      periodo.totalDiarias,
      periodo.totalPresenteismo,
      periodo.totalCaminhoes,
      periodo.totalComissoes,
      periodo.totalGeral,
      '',
    ],
  ];

  const wsDiario = XLSX.utils.aoa_to_sheet(diarioRows);
  wsDiario['!cols'] = [
    { wch: 13 },
    { wch: 8 },
    { wch: 24 },
    { wch: 15 },
    { wch: 18 },
    { wch: 12 },
    { wch: 16 },
    { wch: 16 },
    { wch: 28 },
  ];
  formatCurrencyColumns(
    wsDiario,
    [3, 4, 6, 7],
    1,
    diarioRows.length - 1,
    XLSX.utils.encode_cell
  );
  XLSX.utils.book_append_sheet(wb, wsDiario, 'Diário');

  // Aba 3: Caminhões (opcional)
  if (incluirCaminhoes) {
    const caminhoesRows: (string | number)[][] = [
      [
        'Data Expediente',
        'Horário',
        'Caixas',
        'Comissão (R$)',
        'Categoria',
        'Placa / Identificação',
      ],
    ];

    if (caminhoes.length === 0) {
      caminhoesRows.push([
        'Nenhum caminhão lançado neste período',
        '',
        '',
        0,
        '',
        '',
      ]);
    } else {
      for (const c of caminhoes) {
        caminhoesRows.push([
          formatDateBRFull(c.data),
          c.horario || '-',
          c.quantidadeCaixas ?? '-',
          Number(c.valorComissao) || 0,
          c.botaoLabel || 'Comissão',
          c.identificacao || '-',
        ]);
      }
      caminhoesRows.push([
        'TOTAL',
        '',
        `${caminhoes.length} caminhões`,
        periodo.totalComissoes,
        '',
        '',
      ]);
    }

    const wsCaminhoes = XLSX.utils.aoa_to_sheet(caminhoesRows);
    wsCaminhoes['!cols'] = [
      { wch: 16 },
      { wch: 10 },
      { wch: 14 },
      { wch: 16 },
      { wch: 20 },
      { wch: 28 },
    ];
    formatCurrencyColumns(
      wsCaminhoes,
      [3],
      1,
      caminhoesRows.length - 1,
      XLSX.utils.encode_cell
    );
    XLSX.utils.book_append_sheet(wb, wsCaminhoes, 'Caminhões');
  }

  return { XLSX, wb };
}

export async function exportarFolhaExcel(
  dados: ExportacaoFolhaResponse,
  options: ExportacaoOptions = {}
): Promise<string> {
  const { XLSX, wb } = await buildExcelWorkbook(dados, options);
  const filename = buildExportFilename(dados.periodo, 'xlsx');
  const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;

  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return filename;
}

export async function exportarFolhaPdf(
  dados: ExportacaoFolhaResponse,
  options: ExportacaoOptions = {}
): Promise<string> {
  const incluirCaminhoes = options.incluirCaminhoes ?? true;
  const [{ jsPDF }, autoTableMod] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable =
    (autoTableMod as { default?: (...args: unknown[]) => void }).default ??
    (autoTableMod as { autoTable?: (...args: unknown[]) => void }).autoTable;

  if (typeof autoTable !== 'function') {
    throw new Error('Falha ao inicializar gerador de tabela PDF.');
  }

  const { periodo, config, usuario, dias, caminhoes } = dados;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  // Cabeçalho limpo em fundo branco
  doc.setTextColor(17, 17, 17);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Diárias Log - Extrato de Folha', marginX, 17);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(85, 85, 85);

  const colaborador = usuario?.nome
    ? `${usuario.nome}${usuario.email ? ` (${usuario.email})` : ''}`
    : 'Conta Local';
  const turnoTexto = `${config.nomeTurno || 'Expediente Padrão'} (${config.horarioInicioExpediente} as ${config.horarioFimExpediente})`;
  const periodoTexto = `${sanitizeLabel(periodo.label)} (${formatDateBRFull(periodo.inicio)} a ${formatDateBRFull(periodo.fim)})`;
  const fechamentoTexto = periodo.dataFechamento
    ? formatDateBRFull(periodo.dataFechamento)
    : '-';

  doc.text(`Colaborador: ${colaborador}`, marginX, 24);
  doc.text(`Turno: ${turnoTexto}`, marginX, 29);
  doc.text(
    `Período: ${periodoTexto}  |  Fechamento: ${fechamentoTexto}`,
    marginX,
    34
  );

  doc.setDrawColor(220, 220, 220);
  doc.line(marginX, 38, pageWidth - marginX, 38);

  // 4 caixas de resumo financeiro
  const cardGap = 3;
  const cardWidth = (contentWidth - cardGap * 3) / 4;
  const cardY = 42;
  const cardHeight = 20;

  const cards = [
    {
      title: 'DIÁRIAS FIXAS',
      value: formatBRL(periodo.totalDiarias),
      sub: `${periodo.diasTrabalhados} dia(s) trab.`,
      dark: false,
    },
    {
      title: 'PRESENTEÍSMO',
      value: formatBRL(periodo.totalPresenteismo),
      sub:
        periodo.totalPresenteismoEmAndamento > 0
          ? `${formatBRL(periodo.totalPresenteismoConfirmado)} conf.`
          : 'Confirmado',
      dark: false,
    },
    {
      title: 'COMISSÕES',
      value: formatBRL(periodo.totalComissoes),
      sub: `${periodo.totalCaminhoes} caminhões`,
      dark: false,
    },
    {
      title: 'TOTAL A RECEBER',
      value: formatBRL(periodo.totalGeral),
      sub: 'Valor líquido do período',
      dark: true,
    },
  ];

  cards.forEach((card, idx) => {
    const x = marginX + idx * (cardWidth + cardGap);
    if (card.dark) {
      doc.setFillColor(17, 17, 17);
      doc.setDrawColor(17, 17, 17);
    } else {
      doc.setFillColor(248, 249, 250);
      doc.setDrawColor(224, 226, 230);
    }
    doc.roundedRect(x, cardY, cardWidth, cardHeight, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(card.dark ? 185 : 105, card.dark ? 185 : 105, card.dark ? 185 : 105);
    doc.text(card.title, x + 3, cardY + 5.5);

    doc.setFontSize(11);
    doc.setTextColor(card.dark ? 255 : 17, card.dark ? 255 : 17, card.dark ? 255 : 17);
    doc.text(card.value, x + 3, cardY + 12.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(card.dark ? 210 : 110, card.dark ? 210 : 110, card.dark ? 210 : 110);
    doc.text(card.sub, x + 3, cardY + 17.5);
  });

  // Linha com resumo de comissões por valor e ocorrências
  const comissoesResumo =
    periodo.detalhePorValor.length > 0
      ? periodo.detalhePorValor
          .map((d) => `${d.quantidade}x ${formatBRL(d.valor)}`)
          .join(' | ')
      : 'Nenhum caminhão';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(70, 70, 70);
  doc.text(
    `Resumo: ${periodo.diasTrabalhados} trab. | ${periodo.diasFalta} falta(s) | ${periodo.diasDesativados} folga(s)   -   Comissões: ${comissoesResumo}`,
    marginX,
    68
  );

  // Tabela 1: Detalhamento Diário
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(17, 17, 17);
  doc.text('Detalhamento Diário', marginX, 76);

  autoTable(doc, {
    startY: 79,
    margin: { left: marginX, right: marginX, bottom: 18 },
    head: [
      ['Data', 'Dia', 'Status', 'Diária', 'Present.', 'Cam.', 'Comissões', 'Total Dia'],
    ],
    body: dias.map((d) => [
      formatDateBRFull(d.data),
      d.diaSemanaLabel,
      `${formatDayStatusLabel(d)}${d.ehFechamentoFolha ? ' *' : ''}`,
      formatBRL(d.diariaBase),
      formatBRL(d.presenteismoDia),
      String(d.quantidadeCaminhoes),
      formatBRL(d.totalComissoes),
      formatBRL(d.totalDia),
    ]),
    foot: [
      [
        'TOTAL',
        '',
        `${periodo.diasTrabalhados} trab. / ${periodo.diasFalta} fal.`,
        formatBRL(periodo.totalDiarias),
        formatBRL(periodo.totalPresenteismo),
        String(periodo.totalCaminhoes),
        formatBRL(periodo.totalComissoes),
        formatBRL(periodo.totalGeral),
      ],
    ],
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      cellPadding: 2.2,
      textColor: [25, 25, 25],
      lineColor: [228, 228, 231],
      lineWidth: 0.1,
    },
    headStyles: {
      fillColor: [24, 24, 27],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    footStyles: {
      fillColor: [244, 244, 245],
      textColor: [17, 17, 17],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [250, 250, 250],
    },
    columnStyles: {
      0: { cellWidth: 22 },
      1: { cellWidth: 11 },
      2: { cellWidth: 'auto' },
      3: { halign: 'right', cellWidth: 22 },
      4: { halign: 'right', cellWidth: 20 },
      5: { halign: 'center', cellWidth: 11 },
      6: { halign: 'right', cellWidth: 23 },
      7: { halign: 'right', cellWidth: 24, fontStyle: 'bold' },
    },
  });

  // Tabela 2: Caminhões (quando habilitado e houver registros)
  const lastTableY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY ?? 140;

  if (incluirCaminhoes) {
    let nextY = lastTableY + 9;
    if (nextY > 260) {
      doc.addPage();
      nextY = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(17, 17, 17);
    doc.text(
      `Lançamentos de Caminhões (${caminhoes.length})`,
      marginX,
      nextY
    );

    if (caminhoes.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 100, 100);
      doc.text('Nenhum caminhão lançado neste período.', marginX, nextY + 6);
    } else {
      autoTable(doc, {
        startY: nextY + 3,
        margin: { left: marginX, right: marginX, bottom: 18 },
        head: [['Data', 'Horário', 'Caixas', 'Categoria', 'Placa / Obs.', 'Comissão']],
        body: caminhoes.map((c) => [
          formatDateBRFull(c.data),
          c.horario || '-',
          c.quantidadeCaixas !== null && c.quantidadeCaixas !== undefined
            ? String(c.quantidadeCaixas)
            : '-',
          c.botaoLabel || 'Comissão',
          c.identificacao || '-',
          formatBRL(Number(c.valorComissao) || 0),
        ]),
        foot: [
          [
            'TOTAL',
            '',
            `${caminhoes.length} caminhões`,
            '',
            '',
            formatBRL(periodo.totalComissoes),
          ],
        ],
        styles: {
          font: 'helvetica',
          fontSize: 8,
          cellPadding: 2,
          textColor: [25, 25, 25],
          lineColor: [228, 228, 231],
          lineWidth: 0.1,
        },
        headStyles: {
          fillColor: [39, 39, 42],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
        },
        footStyles: {
          fillColor: [244, 244, 245],
          textColor: [17, 17, 17],
          fontStyle: 'bold',
        },
        alternateRowStyles: {
          fillColor: [250, 250, 250],
        },
        columnStyles: {
          0: { cellWidth: 23 },
          1: { cellWidth: 16, halign: 'center' },
          2: { cellWidth: 18, halign: 'right' },
          3: { cellWidth: 34 },
          4: { cellWidth: 'auto' },
          5: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
        },
      });
    }
  }

  // Rodapé com numeração em todas as páginas
  const totalPages = doc.getNumberOfPages();
  const geradoText = `Gerado em ${formatDateTimeBR(dados.geradoEm)} - Diárias Log`;
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    const pageH = doc.internal.pageSize.getHeight();
    doc.setDrawColor(230, 230, 230);
    doc.line(marginX, pageH - 13, pageWidth - marginX, pageH - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(120, 120, 120);
    doc.text(geradoText, marginX, pageH - 8);
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - marginX, pageH - 8, {
      align: 'right',
    });
  }

  const filename = buildExportFilename(periodo, 'pdf');
  doc.save(filename);
  return filename;
}
