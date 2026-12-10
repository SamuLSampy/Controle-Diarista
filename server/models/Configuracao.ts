import mongoose, { Schema } from 'mongoose';
import { DEFAULT_BOTOES_COMISSAO } from '../../shared/finance.js';
import type { BotaoComissaoDTO, TipoFechamentoFolha } from '../../shared/types.js';

export interface ConfiguracaoDoc {
  userId: string;
  key: string;
  nomeTurno: string;
  configuracaoInicialConcluida: boolean;
  valorDiaria: number;
  presenteismoAtivo: boolean;
  valorPresenteismo: number;
  metaDiasSemana: number;
  diasFolgaSemana: number[];
  tipoFechamentoFolha: TipoFechamentoFolha;
  diaFechamentoFolha: number;
  diaSemanaFechamento: number;
  horarioInicioExpediente: string;
  horarioFimExpediente: string;
  botoesComissao: BotaoComissaoDTO[];
  createdAt: Date;
  updatedAt: Date;
}

const BotaoComissaoSchema = new Schema<BotaoComissaoDTO>(
  {
    id: { type: String, required: true },
    label: { type: String, required: true, trim: true },
    valor: { type: Number, required: true, min: 0.01 },
    descricao: { type: String, default: '', trim: true },
    cor: {
      type: String,
      enum: ['sky', 'amber', 'emerald', 'violet', 'rose', 'cyan'],
      default: 'sky',
    },
    caixasMin: { type: Number, default: null },
    caixasMax: { type: Number, default: null },
  },
  { _id: false }
);

const ConfiguracaoSchema = new Schema<ConfiguracaoDoc>(
  {
    userId: { type: String, required: true, unique: true, default: 'local', index: true },
    key: { type: String, required: true, default: 'default' },
    nomeTurno: { type: String, default: '', trim: true },
    configuracaoInicialConcluida: { type: Boolean, required: true, default: false },
    valorDiaria: { type: Number, required: true, default: 120, min: 0 },
    presenteismoAtivo: { type: Boolean, required: true, default: true },
    valorPresenteismo: { type: Number, required: true, default: 10, min: 0 },
    metaDiasSemana: { type: Number, required: true, default: 6, min: 1, max: 7 },
    diasFolgaSemana: { type: [Number], default: () => [7] },
    tipoFechamentoFolha: {
      type: String,
      enum: ['mensal', 'semanal'],
      required: true,
      default: 'mensal',
    },
    diaFechamentoFolha: { type: Number, required: true, default: 20, min: 1, max: 31 },
    diaSemanaFechamento: { type: Number, required: true, default: 6, min: 1, max: 7 },
    horarioInicioExpediente: { type: String, required: true, default: '22:00' },
    horarioFimExpediente: { type: String, required: true, default: '06:00' },
    botoesComissao: {
      type: [BotaoComissaoSchema],
      default: () => DEFAULT_BOTOES_COMISSAO.map((b) => ({ ...b })),
    },
  },
  {
    collection: 'configuracoes',
    timestamps: true,
  }
);

export const ConfiguracaoModel =
  (mongoose.models.Configuracao as mongoose.Model<ConfiguracaoDoc>) ||
  mongoose.model<ConfiguracaoDoc>('Configuracao', ConfiguracaoSchema);
