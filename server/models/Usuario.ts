import mongoose, { Schema } from 'mongoose';
import type { UserRole } from '../../shared/types.js';

export interface UsuarioDoc {
  googleId: string;
  email: string;
  nome: string;
  foto: string;
  role: UserRole;
  ultimoLoginEm: Date;
  createdAt: Date;
  updatedAt: Date;
}

const UsuarioSchema = new Schema<UsuarioDoc>(
  {
    googleId: { type: String, required: true, unique: true, index: true },
    email: { type: String, required: true, unique: true, index: true },
    nome: { type: String, required: true },
    foto: { type: String, default: '' },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
      required: true,
    },
    ultimoLoginEm: { type: Date, default: Date.now },
  },
  {
    collection: 'usuarios',
    timestamps: true,
  }
);

export const UsuarioModel =
  (mongoose.models.Usuario as mongoose.Model<UsuarioDoc>) ||
  mongoose.model<UsuarioDoc>('Usuario', UsuarioSchema);
