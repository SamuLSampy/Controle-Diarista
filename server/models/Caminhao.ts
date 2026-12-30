import mongoose, { Schema, type Types } from 'mongoose';
import type { CorBotao } from '../../shared/types.js';

export interface CaminhaoDoc {
  userId: string;
  expedienteId?: Types.ObjectId;
  extraId?: Types.ObjectId | null;
  data: string;
  horario: string;
  registradoEm: Date;
  quantidadeCaixas: number | null;
  valorComissao: number;
  identificacao: string;
  botaoLabel: string;
  botaoCor: CorBotao | '';
  createdAt: Date;
  updatedAt: Date;
}

const CaminhaoSchema = new Schema<CaminhaoDoc>(
  {
    userId: { type: String, required: true, default: 'local', index: true },
    expedienteId: { type: Schema.Types.ObjectId, ref: 'Expediente', index: true },
    extraId: { type: Schema.Types.ObjectId, ref: 'TurnoExtra', default: null, index: true },
    data: { type: String, required: true, index: true },
    horario: { type: String, required: true },
    registradoEm: { type: Date, required: true, default: Date.now },
    quantidadeCaixas: { type: Number, default: null, min: 0 },
    valorComissao: { type: Number, required: true, min: 0.01 },
    identificacao: { type: String, default: '', trim: true },
    botaoLabel: { type: String, default: '', trim: true },
    botaoCor: { type: String, default: '' },
  },
  {
    collection: 'caminhoes',
    timestamps: true,
  }
);

CaminhaoSchema.index({ userId: 1, data: 1, registradoEm: -1 });

export const CaminhaoModel =
  (mongoose.models.Caminhao as mongoose.Model<CaminhaoDoc>) ||
  mongoose.model<CaminhaoDoc>('Caminhao', CaminhaoSchema);
