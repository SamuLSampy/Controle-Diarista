import { parseDateStr } from '../../shared/dates';
import type {
  ExportacaoDiaDTO,
  ExportacaoFolhaResponse,
  ResumoPeriodoDTO,
} from '../../shared/types';
import { formatBRL } from './format';

export interface ExportacaoOptions {
  mostrarValores?: boolean;
  incluirDetalhamentoDiario?: boolean;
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
  if (dia.adiadoParaProximaFolha) return 'Pago na próxima folha';
  if (dia.ehExtra) {
    const label = `Extra (${dia.turnoCodigo || 'Extra'})`;
    return dia.transferidoDaFolhaAnterior ? `${label} (Folha anterior)` : label;
  }
  let baseLabel = 'Sem registro';
  if (dia.status === 'trabalhado') baseLabel = 'Presente';
  else if (dia.status === 'falta') baseLabel = 'Falta';
  else if (dia.status === 'folga') baseLabel = 'Sem Operação';
  else if (dia.ehFolgaFixa) baseLabel = 'Sem Operação';
  return dia.transferidoDaFolhaAnterior
    ? `${baseLabel} (Folha anterior)`
    : baseLabel;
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
  const mostrarValores = options.mostrarValores ?? true;
  const incluirDetalhamentoDiario = options.incluirDetalhamentoDiario ?? true;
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

  // Aba 1: Resumo (incluída quando Mostrar valores está ativo ou nenhuma outra tabela selecionada)
  if (mostrarValores || (!incluirDetalhamentoDiario && !incluirCaminhoes)) {
    const resumoRows: (string | number)[][] = [
      ['Campo', 'Valor'],
      ['Colaborador', usuario?.nome || 'Conta Local'],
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
      ['Turnos Extras', periodo.quantidadeExtras ?? 0],
      ['Faltas', periodo.diasFalta],
      ['Dias Sem Operação', periodo.diasDesativados],
      ['Total de Caminhões', periodo.totalCaminhoes],
    ];

    const currencyRows: number[] = [];
    if (mostrarValores) {
      currencyRows.push(resumoRows.length);
      resumoRows.push(['Diárias Fixas (R$)', periodo.totalDiarias]);
      if ((periodo.totalExtras ?? 0) > 0 || (periodo.quantidadeExtras ?? 0) > 0) {
        currencyRows.push(resumoRows.length);
        resumoRows.push(['Diárias Extras (R$)', periodo.totalExtras ?? 0]);
      }
      currencyRows.push(resumoRows.length);
      resumoRows.push(['Presenteísmo (R$)', periodo.totalPresenteismo]);
      resumoRows.push(['Situação Presenteísmo', presenteismoDetalhe]);
      currencyRows.push(resumoRows.length);
      resumoRows.push(['Comissões (R$)', periodo.totalComissoes]);
      resumoRows.push(['Detalhamento Comissões', comissoesDetalhe]);
      currencyRows.push(resumoRows.length);
      resumoRows.push(['TOTAL (R$)', periodo.totalGeral]);
    }
    resumoRows.push(['Gerado em', formatDateTimeBR(dados.geradoEm)]);

    const wsResumo = XLSX.utils.aoa_to_sheet(resumoRows);
    wsResumo['!cols'] = [{ wch: 30 }, { wch: 46 }];
    for (const rowIdx of currencyRows) {
      const ref = XLSX.utils.encode_cell({ r: rowIdx, c: 1 });
      const cell = wsResumo[ref] as { t?: string; z?: string } | undefined;
      if (cell && cell.t === 'n') {
        cell.z = BRL_NUM_FMT;
      }
    }
    XLSX.utils.book_append_sheet(wb, wsResumo, 'Resumo');
  }

  // Aba 2: Diário (opcional)
  if (incluirDetalhamentoDiario) {
    const diarioRows: (string | number)[][] = mostrarValores
      ? [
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
            `${periodo.diasTrabalhados} trab. | ${periodo.diasFalta} falta(s) | ${periodo.diasDesativados} sem op.`,
            periodo.totalDiarias + (periodo.totalExtras ?? 0),
            periodo.totalPresenteismo,
            periodo.totalCaminhoes,
            periodo.totalComissoes,
            periodo.totalGeral,
            '',
          ],
        ]
      : [
          ['Data', 'Dia', 'Status'],
          ...dias.map((d) => [
            formatDateBRFull(d.data),
            d.diaSemanaLabel,
            `${formatDayStatusLabel(d)}${d.ehFechamentoFolha ? ' (Fechamento)' : ''}`,
          ]),
          [
            'TOTAL',
            '',
            `${periodo.diasTrabalhados} trab. | ${periodo.diasFalta} falta(s) | ${periodo.diasDesativados} sem op.`,
          ],
        ];

    const wsDiario = XLSX.utils.aoa_to_sheet(diarioRows);
    wsDiario['!cols'] = mostrarValores
      ? [
          { wch: 13 },
          { wch: 8 },
          { wch: 24 },
          { wch: 15 },
          { wch: 18 },
          { wch: 12 },
          { wch: 16 },
          { wch: 16 },
          { wch: 28 },
        ]
      : [{ wch: 14 }, { wch: 9 }, { wch: 30 }];

    if (mostrarValores) {
      formatCurrencyColumns(
        wsDiario,
        [3, 4, 6, 7],
        1,
        diarioRows.length - 1,
        XLSX.utils.encode_cell
      );
    }
    XLSX.utils.book_append_sheet(wb, wsDiario, 'Diário');
  }

  // Aba 3: Caminhões (opcional)
  if (incluirCaminhoes) {
    const caminhoesRows: (string | number)[][] = mostrarValores
      ? [['Data', 'Horário', 'Caixas', 'Categoria', 'Doca / ID', 'Comissão (R$)']]
      : [['Data', 'Horário', 'Caixas', 'Categoria', 'Doca / ID']];

    if (caminhoes.length === 0) {
      caminhoesRows.push(
        mostrarValores
          ? ['Nenhum caminhão lançado neste período', '', '', '', '', 0]
          : ['Nenhum caminhão lançado neste período', '', '', '', '']
      );
    } else {
      for (const c of caminhoes) {
        const baseRow: (string | number)[] = [
          formatDateBRFull(c.data),
          c.horario || '-',
          c.quantidadeCaixas ?? '-',
          c.botaoLabel || 'Comissão',
          c.identificacao || '-',
        ];
        if (mostrarValores) {
          baseRow.push(Number(c.valorComissao) || 0);
        }
        caminhoesRows.push(baseRow);
      }

      const totalRow: (string | number)[] = [
        'TOTAL',
        '',
        `${caminhoes.length} caminhões`,
        '',
        '',
      ];
      if (mostrarValores) {
        totalRow.push(periodo.totalComissoes);
      }
      caminhoesRows.push(totalRow);
    }

    const wsCaminhoes = XLSX.utils.aoa_to_sheet(caminhoesRows);
    wsCaminhoes['!cols'] = mostrarValores
      ? [
          { wch: 14 },
          { wch: 10 },
          { wch: 14 },
          { wch: 20 },
          { wch: 16 },
          { wch: 16 },
        ]
      : [
          { wch: 14 },
          { wch: 10 },
          { wch: 14 },
          { wch: 20 },
          { wch: 16 },
        ];

    if (mostrarValores) {
      formatCurrencyColumns(
        wsCaminhoes,
        [5],
        1,
        caminhoesRows.length - 1,
        XLSX.utils.encode_cell
      );
    }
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

export async function buildPdfDocument(
  dados: ExportacaoFolhaResponse,
  options: ExportacaoOptions = {}
) {
  const mostrarValores = options.mostrarValores ?? true;
  const incluirDetalhamentoDiario = options.incluirDetalhamentoDiario ?? true;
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

  const { periodo, usuario, dias, caminhoes } = dados;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  // Cabeçalho limpo em fundo branco (apenas Fechamento de Folha, Colaborador e Período)
  doc.setTextColor(17, 17, 17);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Fechamento de Folha', marginX, 17);

  const colaboradorNome = usuario?.nome || 'Conta Local';
  const periodoTexto = `${sanitizeLabel(periodo.label)} (${formatDateBRFull(periodo.inicio)} a ${formatDateBRFull(periodo.fim)})`;
  const fechamentoTexto = periodo.dataFechamento
    ? formatDateBRFull(periodo.dataFechamento)
    : '-';

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(34, 34, 34);
  doc.text('Colaborador:', marginX, 24);
  const colabLabelW = doc.getTextWidth('Colaborador:');
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(85, 85, 85);
  doc.text(` ${colaboradorNome}`, marginX + colabLabelW, 24);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(34, 34, 34);
  doc.text('Período:', marginX, 29.5);
  const periodoLabelW = doc.getTextWidth('Período:');
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(85, 85, 85);
  doc.text(
    ` ${periodoTexto} | Fechamento: ${fechamentoTexto}`,
    marginX + periodoLabelW,
    29.5
  );

  let cursorY = 39;

  // Bloco de valores no topo (oculto quando Mostrar valores está desativado)
  if (mostrarValores) {
    const cardGap = 3;
    const cardWidth = (contentWidth - cardGap * 3) / 4;
    const cardY = 36;
    const cardHeight = 20;

    const cards = [
      {
        title: 'DIÁRIAS FIXAS',
        value: formatBRL(periodo.totalDiarias + (periodo.totalExtras ?? 0)),
        sub:
          (periodo.quantidadeExtras ?? 0) > 0
            ? `${periodo.diasTrabalhados} trab. + ${periodo.quantidadeExtras} extra(s)`
            : `${periodo.diasTrabalhados} dia(s) trab.`,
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
        title: 'TOTAL',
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
      doc.setTextColor(
        card.dark ? 185 : 105,
        card.dark ? 185 : 105,
        card.dark ? 185 : 105
      );
      doc.text(card.title, x + 3, cardY + 5.5);

      doc.setFontSize(11);
      doc.setTextColor(
        card.dark ? 255 : 17,
        card.dark ? 255 : 17,
        card.dark ? 255 : 17
      );
      doc.text(card.value, x + 3, cardY + 12.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(
        card.dark ? 210 : 110,
        card.dark ? 210 : 110,
        card.dark ? 210 : 110
      );
      doc.text(card.sub, x + 3, cardY + 17.5);
    });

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
      `Resumo: ${periodo.diasTrabalhados} trab.${(periodo.quantidadeExtras ?? 0) > 0 ? ` | ${periodo.quantidadeExtras} extra(s)` : ''} | ${periodo.diasFalta} falta(s) | ${periodo.diasDesativados} sem op. - Comissões: ${comissoesResumo}`,
      marginX,
      62
    );

    cursorY = 71;
  }

  // Tabela 1: Detalhamento Diário (opcional)
  if (incluirDetalhamentoDiario) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(17, 17, 17);
    doc.text('Detalhamento Diário', marginX, cursorY);

    autoTable(doc, {
      startY: cursorY + 3,
      margin: { left: marginX, right: marginX, bottom: 18 },
      head: mostrarValores
        ? [
            [
              'Data',
              'Dia',
              'Status',
              'Diária',
              'Present.',
              'Cam.',
              'Comissões',
              'Total Dia',
            ],
          ]
        : [['Data', 'Dia', 'Status']],
      body: dias.map((d) =>
        mostrarValores
          ? [
              formatDateBRFull(d.data),
              d.diaSemanaLabel,
              `${formatDayStatusLabel(d)}${d.ehFechamentoFolha ? ' *' : ''}`,
              formatBRL(d.diariaBase),
              formatBRL(d.presenteismoDia),
              String(d.quantidadeCaminhoes),
              formatBRL(d.totalComissoes),
              formatBRL(d.totalDia),
            ]
          : [
              formatDateBRFull(d.data),
              d.diaSemanaLabel,
              `${formatDayStatusLabel(d)}${d.ehFechamentoFolha ? ' *' : ''}`,
            ]
      ),
      foot: mostrarValores
        ? [
            [
              'TOTAL',
              '',
              `${periodo.diasTrabalhados} trab. / ${periodo.diasFalta} fal.`,
              formatBRL(periodo.totalDiarias + (periodo.totalExtras ?? 0)),
              formatBRL(periodo.totalPresenteismo),
              String(periodo.totalCaminhoes),
              formatBRL(periodo.totalComissoes),
              formatBRL(periodo.totalGeral),
            ],
          ]
        : [
            [
              'TOTAL',
              '',
              `${periodo.diasTrabalhados} trab. / ${periodo.diasFalta} fal.`,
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
      columnStyles: mostrarValores
        ? {
            0: { cellWidth: 22 },
            1: { cellWidth: 11 },
            2: { cellWidth: 'auto' },
            3: { halign: 'right', cellWidth: 22 },
            4: { halign: 'right', cellWidth: 20 },
            5: { halign: 'center', cellWidth: 11 },
            6: { halign: 'right', cellWidth: 23 },
            7: { halign: 'right', cellWidth: 24, fontStyle: 'bold' },
          }
        : {
            0: { cellWidth: 32 },
            1: { cellWidth: 20, halign: 'center' },
            2: { cellWidth: 'auto' },
          },
    });

    const lastTableY =
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
        ?.finalY ?? cursorY + 30;
    cursorY = lastTableY + 9;
  }

  // Tabela 2: Lançamentos de Caminhões (opcional)
  if (incluirCaminhoes) {
    if (cursorY > 260) {
      doc.addPage();
      cursorY = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(17, 17, 17);
    doc.text(
      `Lançamentos de Caminhões (${caminhoes.length})`,
      marginX,
      cursorY
    );

    if (caminhoes.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 100, 100);
      doc.text('Nenhum caminhão lançado neste período.', marginX, cursorY + 6);
    } else {
      autoTable(doc, {
        startY: cursorY + 3,
        margin: { left: marginX, right: marginX, bottom: 18 },
        head: mostrarValores
          ? [['Data', 'Horário', 'Caixas', 'Categoria', 'Doca / ID', 'Comissão']]
          : [['Data', 'Horário', 'Caixas', 'Categoria', 'Doca / ID']],
        body: caminhoes.map((c) => {
          const row = [
            formatDateBRFull(c.data),
            c.horario || '-',
            c.quantidadeCaixas !== null && c.quantidadeCaixas !== undefined
              ? String(c.quantidadeCaixas)
              : '-',
            c.botaoLabel || 'Comissão',
            c.identificacao || '-',
          ];
          if (mostrarValores) {
            row.push(formatBRL(Number(c.valorComissao) || 0));
          }
          return row;
        }),
        foot: [
          mostrarValores
            ? [
                'TOTAL',
                '',
                `${caminhoes.length} caminhões`,
                '',
                '',
                formatBRL(periodo.totalComissoes),
              ]
            : ['TOTAL', '', `${caminhoes.length} caminhões`, '', ''],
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
        columnStyles: mostrarValores
          ? {
              0: { cellWidth: 23 },
              1: { cellWidth: 16, halign: 'center' },
              2: { cellWidth: 18, halign: 'center' },
              3: { cellWidth: 'auto' },
              4: { cellWidth: 24, halign: 'center' },
              5: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
            }
          : {
              0: { cellWidth: 26 },
              1: { cellWidth: 20, halign: 'center' },
              2: { cellWidth: 24, halign: 'center' },
              3: { cellWidth: 'auto' },
              4: { cellWidth: 28, halign: 'center' },
            },
      });
    }
  }

  // Rodapé com numeração em todas as páginas
  const totalPages = doc.getNumberOfPages();
  const geradoText = `Gerado em ${formatDateTimeBR(dados.geradoEm)}`;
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
  return { doc, filename };
}

export async function exportarFolhaPdf(
  dados: ExportacaoFolhaResponse,
  options: ExportacaoOptions = {}
): Promise<string> {
  const { doc, filename } = await buildPdfDocument(dados, options);
  doc.save(filename);
  return filename;
}

function formatDocaLabel(identificacao?: string): string | null {
  const normalized = (identificacao ?? '').trim().replace(/\s+/g, ' ');
  if (!normalized) return null;
  if (/^doca\b/i.test(normalized)) return normalized;
  return `Doca ${normalized}`;
}

/**
 * Formata a lista de caminhões em texto simples para WhatsApp, sempre no formato fixo:
 * `- DD/MM/YYYY - HH:mm - Categoria - Doca XX` (omitindo a doca quando não preenchida)
 * (sem título, sem valores e independente dos checkboxes de Excel/PDF).
 */
export function formatarCaminhoesParaTransferencia(
  dados: ExportacaoFolhaResponse
): string {
  if (!dados.caminhoes || dados.caminhoes.length === 0) return '';
  return dados.caminhoes
    .map((c) => {
      const base = `- ${formatDateBRFull(c.data)} - ${c.horario || '-'} - ${c.botaoLabel || 'Comissão'}`;
      const doca = formatDocaLabel(c.identificacao);
      return doca ? `${base} - ${doca}` : base;
    })
    .join('\n');
}

export async function copiarTextoParaTransferencia(texto: string): Promise<void> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(texto);
      return;
    } catch {
      // Fallback via textarea para WebViews/mobile ou contextos sem permissão direta
    }
  }

  const textarea = document.createElement('textarea');
  textarea.value = texto;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  textarea.setSelectionRange(0, texto.length);

  const ok = document.execCommand('copy');
  document.body.removeChild(textarea);
  if (!ok) {
    throw new Error('Não foi possível copiar para a área de transferência.');
  }
}

export type ShareResult = 'shared' | 'cancelled' | 'copied_fallback';

/**
 * Abre o menu nativo de compartilhamento (Web Share API) enviando somente `text`,
 * para que apps como WhatsApp recebam exatamente a lista formatada.
 * Caso indisponível ou falhe (exceto cancelamento), copia como fallback.
 */
export async function compartilharTexto(texto: string): Promise<ShareResult> {
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function'
  ) {
    try {
      await navigator.share({ text: texto });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fallback para área de transferência em caso de erro inesperado
    }
  }

  await copiarTextoParaTransferencia(texto);
  return 'copied_fallback';
}
