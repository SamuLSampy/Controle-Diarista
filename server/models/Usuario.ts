import mongoose, { Schema } from 'mongoose';

export interface UsuarioDoc {
  googleId: string;
  email: string;
  nome: string;
  foto: string;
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
