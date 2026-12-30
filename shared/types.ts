export type StatusExpediente = 'trabalhado' | 'falta' | 'folga';

export type StatusPresenteismo =
  | 'ativo'
  | 'em_andamento'
  | 'perdido'
  | 'desativado';

export type MotivoPresenteismo =
  | 'meta_atingida'
  | 'em_progresso'
  | 'falta_na_semana'
  | 'semana_fechada_incompleta'
  | 'regra_desativada'
  | 'sem_dias_ativos';

export type CorBotao = 'sky' | 'amber' | 'emerald' | 'violet' | 'rose' | 'cyan';

export interface BotaoComissaoDTO {
  id: string;
  label: string;
  valor: number;
  descricao: string;
  cor: CorBotao;
  caixasMin: number | null;
  caixasMax: number | null;
}

export type TipoFechamentoFolha = 'mensal' | 'semanal';

export interface ConfiguracaoDTO {
  nomeTurno: string;
  configuracaoInicialConcluida: boolean;
  valorDiaria: number;
  presenteismoAtivo: boolean;
  valorPresenteismo: number;
  metaDiasSemana: number;
  diasFolgaSemana: number[]; // 1=Seg .. 7=Dom (padrão [7])
  tipoFechamentoFolha: TipoFechamentoFolha;
  diaFechamentoFolha: number;
  diaSemanaFechamento: number; // 1=Seg .. 7=Dom
  horarioInicioExpediente: string; // HH:mm
  horarioFimExpediente: string; // HH:mm
  botoesComissao: BotaoComissaoDTO[];
  updatedAt?: string;
}

export interface AnaliseTurnoDTO {
  valido: boolean;
  isOvernight: boolean;
  diasCobertos: number;
  duracaoMinutos: number;
  duracaoFormatada: string;
  rolloverHHmm: string;
  erro?: string;
}

export interface ExpedienteDTO {
  _id?: string;
  data: string; // YYYY-MM-DD (data de início do turno operacional)
  semanaInicio: string; // YYYY-MM-DD (Segunda-feira)
  status: StatusExpediente;
  diariaBase: number;
  statusPresenteismoSemana: StatusPresenteismo;
  valorPresenteismoAplicado: number;
  observacoes: string;
}

export type CodigoTurnoExtra = 'T1' | 'T2' | 'T3';

export interface TurnoExtraDTO {
  _id: string;
  data: string; // YYYY-MM-DD (data de início do turno extra)
  turnoCodigo: CodigoTurnoExtra;
  horarioInicio: string; // HH:mm
  horarioFim: string; // HH:mm
  diariaBase: number;
  observacoes: string;
}

export interface SlotTurnoRef {
  data: string;
  extraId: string | null;
  label?: string;
}

export interface CaminhaoDTO {
  _id: string;
  expedienteId?: string;
  extraId?: string | null;
  data: string; // YYYY-MM-DD (data do turno operacional)
  horario: string; // HH:mm
  registradoEm: string; // ISO string
  quantidadeCaixas: number | null;
  valorComissao: number;
  identificacao: string;
  botaoLabel?: string;
  botaoCor?: CorBotao | '';
}

export interface DetalheComissaoValorDTO {
  valor: number;
  quantidade: number;
  total: number;
}

export interface DiaSemanaInfo {
  data: string;
  diaSemanaLabel: string; // Seg, Ter, ...
  status: StatusExpediente | null;
  ehFolgaFixa: boolean;
  adiadoParaProximaFolha?: boolean;
  transferidoDaFolhaAnterior?: boolean;
  corDestaque?: CorBotao | null;
  origemExcecao?: boolean;
  excecaoMotivo?: string;
  quantidadeExtras?: number;
}

export interface WeekPresenteismoDTO {
  semanaInicio: string; // Segunda YYYY-MM-DD
  semanaFimOperacional: string; // Sábado YYYY-MM-DD
  diasTrabalhados: number;
  diasFalta: number;
  diasDesativados: number;
  metaDias: number;
  metaEfetiva: number;
  semanaFechada: boolean;
  status: StatusPresenteismo;
  motivo: MotivoPresenteismo;
  valorPorDia: number;
  valorTotal: number;
  confirmado: boolean;
  mensagem: string;
  dias: DiaSemanaInfo[];
  datasTransferidasEntrada?: string[];
  datasAdiadasSaida?: string[];
  quantidadeExtras?: number;
}

export interface TurnoInfoDTO {
  operationalDate: string; // YYYY-MM-DD
  shiftEndDate: string; // YYYY-MM-DD
  isOvernight: boolean;
  inAfterMidnightPortion: boolean;
  horarioInicio: string;
  horarioFim: string;
  rolloverHHmm: string;
}

export interface ResumoDiaDTO {
  data: string;
  status: StatusExpediente | null;
  diariaBase: number;
  presenteismoDia: number;
  presenteismoConfirmado: boolean;
  totalComissoes: number;
  quantidadeCaminhoes: number;
  detalhePorValor: DetalheComissaoValorDTO[];
  totalEstimado: number;
  adiadoParaProximaFolha?: boolean;
  excecaoTipo?: TipoExcecaoCalendario | null;
  excecaoCor?: CorBotao | null;
  excecaoMotivo?: string;
  origemExcecao?: boolean;
  ehExtra?: boolean;
  extraId?: string | null;
  turnoExtraCodigo?: CodigoTurnoExtra | null;
  totalExtrasHoje?: number;
  quantidadeExtrasHoje?: number;
}

export interface ResumoSemanaDTO {
  semanaInicio: string;
  semanaFimOperacional: string;
  presenteismo: WeekPresenteismoDTO;
  totalDiarias: number;
  totalExtras?: number;
  quantidadeExtras?: number;
  totalComissoes: number;
  totalPresenteismo: number;
  totalCaminhoes: number;
  detalhePorValor: DetalheComissaoValorDTO[];
  totalGeral: number;
}

export type ModoPeriodo = 'folha' | 'calendario';

export interface ResumoPeriodoDTO {
  modo: ModoPeriodo;
  inicio: string;
  fim: string;
  dataFechamento: string | null;
  label: string;
  diasTrabalhados: number;
  diasFalta: number;
  diasDesativados: number;
  totalDiarias: number;
  totalExtras?: number;
  quantidadeExtras?: number;
  totalPresenteismo: number;
  totalPresenteismoConfirmado: number;
  totalPresenteismoEmAndamento: number;
  totalComissoes: number;
  totalCaminhoes: number;
  detalhePorValor: DetalheComissaoValorDTO[];
  totalGeral: number;
}

export interface ExpedienteDetalheResponse {
  data: string;
  ehFechamentoFolha: boolean;
  turnoInfo: TurnoInfoDTO;
  config: ConfiguracaoDTO;
  expediente: ExpedienteDTO | null;
  caminhoes: CaminhaoDTO[];
  presenteismoSemana: WeekPresenteismoDTO;
  resumoDia: ResumoDiaDTO;
  excecoesDia?: ExcecaoCalendarioDTO[];
  extraAtivo?: TurnoExtraDTO | null;
  extrasDoDia?: TurnoExtraDTO[];
  prevSlot?: SlotTurnoRef;
  nextSlot?: SlotTurnoRef;
  turnoAutoResolvido?: SlotTurnoRef;
}

export interface ResumoCompletoResponse {
  hojeData: string;
  config: ConfiguracaoDTO;
  hoje: ResumoDiaDTO;
  semanaAtual: ResumoSemanaDTO;
  periodo: ResumoPeriodoDTO;
}

export interface CalendarioDiaDTO {
  data: string;
  diaNumero: number;
  status: StatusExpediente | null;
  diariaBase: number;
  presenteismoDia: number;
  statusPresenteismoSemana: StatusPresenteismo;
  totalComissoes: number;
  quantidadeCaminhoes: number;
  totalDia: number;
  ehHoje: boolean;
  ehFechamentoFolha: boolean;
  ehFolgaFixa: boolean;
  corDestaque?: CorBotao | null;
  excecaoTipo?: TipoExcecaoCalendario | null;
  excecaoMotivo?: string;
  origemExcecao?: boolean;
  quantidadeExtras?: number;
}

export interface CalendarioMesResponse {
  ano: number;
  mes: number; // 1..12
  tipoFechamentoFolha: TipoFechamentoFolha;
  diaFechamentoFolha: number;
  diaSemanaFechamento: number;
  dataFechamentoNoMes: string;
  datasFechamentoNoMes: string[];
  dias: CalendarioDiaDTO[];
}

export interface UsuarioDTO {
  id: string;
  email: string;
  nome: string;
  foto: string;
}

export type UserRole = 'user' | 'admin';

export type TipoExcecaoCalendario = 'sem_operacao' | 'adiar_pagamento';

export type EscopoExcecaoCalendario = 'todos' | 'turno';

export interface ExcecaoCalendarioDTO {
  _id: string;
  data: string;
  tipo: TipoExcecaoCalendario;
  escopoTipo: EscopoExcecaoCalendario;
  horarioInicio: string;
  horarioFim: string;
  cor: CorBotao;
  motivo: string;
  ativo: boolean;
  criadoPor?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthMeResponse {
  authenticated: boolean;
  googleEnabled: boolean;
  googleClientId: string | null;
  user: UsuarioDTO | null;
  hasLocalData: boolean;
  isAdmin?: boolean;
  sessionToken?: string;
}

export interface BootstrapResponse {
  auth: AuthMeResponse;
  expedienteAtual: ExpedienteDetalheResponse;
}

export interface HealthResponse {
  ok: boolean;
  dbState: 'connected' | 'connecting' | 'disconnected' | 'disconnecting';
  dbName: string;
  lastError: string | null;
}

export interface ExportacaoDiaDTO {
  data: string;
  diaSemanaLabel: string;
  status: StatusExpediente | null;
  ehFolgaFixa: boolean;
  ehFechamentoFolha: boolean;
  diariaBase: number;
  presenteismoDia: number;
  statusPresenteismoSemana: StatusPresenteismo;
  quantidadeCaminhoes: number;
  totalComissoes: number;
  totalDia: number;
  observacoes: string;
  adiadoParaProximaFolha?: boolean;
  transferidoDaFolhaAnterior?: boolean;
  excecaoMotivo?: string;
  ehExtra?: boolean;
  turnoCodigo?: CodigoTurnoExtra | '';
}

export interface ExportacaoFolhaResponse {
  geradoEm: string;
  hojeData: string;
  usuario: {
    nome: string;
    email: string;
  } | null;
  config: ConfiguracaoDTO;
  periodo: ResumoPeriodoDTO;
  dias: ExportacaoDiaDTO[];
  caminhoes: CaminhaoDTO[];
}
