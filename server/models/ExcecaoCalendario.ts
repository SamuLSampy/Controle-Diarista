import mongoose, { Schema } from 'mongoose';
import type {
  CorBotao,
  EscopoExcecaoCalendario,
  TipoExcecaoCalendario,
} from '../../shared/types.js';

export interface ExcecaoCalendarioDoc {
  data: string;
  tipo: TipoExcecaoCalendario;
  escopoTipo: EscopoExcecaoCalendario;
  horarioInicio: string;
  horarioFim: string;
  cor: CorBotao;
  motivo: string;
  ativo: boolean;
  criadoPor: string;
  createdAt: Date;
  updatedAt: Date;
}

const ExcecaoCalendarioSchema = new Schema<ExcecaoCalendarioDoc>(
  {
    data: { type: String, required: true, index: true },
    tipo: {
      type: String,
      enum: ['sem_operacao', 'adiar_pagamento'],
      required: true,
    },
    escopoTipo: {
      type: String,
      enum: ['todos', 'turno'],
      required: true,
      default: 'todos',
    },
    horarioInicio: { type: String, default: '', trim: true },
    horarioFim: { type: String, default: '', trim: true },
    cor: {
      type: String,
      enum: ['sky', 'amber', 'emerald', 'violet', 'rose', 'cyan'],
      default: 'violet',
      required: true,
    },
    motivo: { type: String, default: '', trim: true, maxlength: 120 },
    ativo: { type: Boolean, default: true, required: true, index: true },
    criadoPor: { type: String, default: '' },
  },
  {
    collection: 'excecoes_calendario',
    timestamps: true,
  }
);

ExcecaoCalendarioSchema.index({ ativo: 1, data: 1 });

export const ExcecaoCalendarioModel =
  (mongoose.models.ExcecaoCalendario as mongoose.Model<ExcecaoCalendarioDoc>) ||
  mongoose.model<ExcecaoCalendarioDoc>(
    'ExcecaoCalendario',
    ExcecaoCalendarioSchema
  );
