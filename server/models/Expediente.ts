import mongoose, { Schema } from 'mongoose';
import type { StatusExpediente, StatusPresenteismo } from '../../shared/types.js';

export interface ExpedienteDoc {
  userId: string;
  data: string;
  semanaInicio: string;
  status: StatusExpediente;
  diariaBase: number;
  statusPresenteismoSemana: StatusPresenteismo;
  valorPresenteismoAplicado: number;
  observacoes: string;
  createdAt: Date;
  updatedAt: Date;
}

const ExpedienteSchema = new Schema<ExpedienteDoc>(
  {
    userId: { type: String, required: true, default: 'local', index: true },
    data: { type: String, required: true, index: true },
    semanaInicio: { type: String, required: true, index: true },
    status: { type: String, enum: ['trabalhado', 'falta', 'folga'], required: true },
    diariaBase: { type: Number, required: true, default: 120, min: 0 },
    statusPresenteismoSemana: {
      type: String,
      enum: ['ativo', 'em_andamento', 'perdido', 'desativado'],
      default: 'em_andamento',
    },
    valorPresenteismoAplicado: { type: Number, default: 0, min: 0 },
    observacoes: { type: String, default: '' },
  },
  {
    collection: 'expedientes',
    timestamps: true,
  }
);

ExpedienteSchema.index({ userId: 1, data: 1 }, { unique: true });
ExpedienteSchema.index({ userId: 1, semanaInicio: 1 });

export const ExpedienteModel =
  (mongoose.models.Expediente as mongoose.Model<ExpedienteDoc>) ||
  mongoose.model<ExpedienteDoc>('Expediente', ExpedienteSchema);
