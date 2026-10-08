export interface PublicProduct {
  id: string;
  sku: string;
  modelo: string;
  marca: string;
  clasificacion: 'A' | 'B' | 'C';
  estado: 'Stock' | 'Apartado' | 'Vendido';
  precio_publicacion: number;
  imagenes?: string[];
  especificaciones?: { resumen?: string };
}
