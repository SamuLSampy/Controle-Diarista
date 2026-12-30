import mongoose, { Schema } from 'mongoose';
import type { CodigoTurnoExtra } from '../../shared/types.js';

export interface TurnoExtraDoc {
  userId: string;
  data: string; // YYYY-MM-DD (data de início do turno extra)
  turnoCodigo: CodigoTurnoExtra;
  horarioInicio: string; // HH:mm
  horarioFim: string; // HH:mm
  diariaBase: number;
  observacoes: string;
  createdAt: Date;
  updatedAt: Date;
}

const TurnoExtraSchema = new Schema<TurnoExtraDoc>(
  {
    userId: { type: String, required: true, index: true },
    data: { type: String, required: true, index: true },
    turnoCodigo: {
      type: String,
      enum: ['T1', 'T2', 'T3'],
      required: true,
    },
    horarioInicio: { type: String, required: true },
    horarioFim: { type: String, required: true },
    diariaBase: { type: Number, required: true, default: 120, min: 0 },
    observacoes: { type: String, default: '', trim: true, maxlength: 160 },
  },
  {
    collection: 'turnos_extras',
    timestamps: true,
  }
);

TurnoExtraSchema.index(
  { userId: 1, data: 1, turnoCodigo: 1 },
  { unique: true }
);
TurnoExtraSchema.index({ userId: 1, data: 1 });

export const TurnoExtraModel =
  (mongoose.models.TurnoExtra as mongoose.Model<TurnoExtraDoc>) ||
  mongoose.model<TurnoExtraDoc>('TurnoExtra', TurnoExtraSchema);
