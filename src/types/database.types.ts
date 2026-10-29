// Contract for STACK_ACTIVAR_SUPABASE.sql, based on the approved schema screenshot.
// NOT generated from the live database. Verify defaults, generated columns and FK names
// before activation, then replace with `supabase gen types typescript` output.
// UUID and timestamp defaults are established by the activation SQL.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];
type NullableKeys<R> = { [K in keyof R]: null extends R[K] ? K : never }[keyof R];
type Table<R, Defaults extends keyof R = never> = {
  Row: R;
  Insert: Omit<R, NullableKeys<R> | Defaults> & Partial<Pick<R, NullableKeys<R> | Defaults>>;
  Update: Partial<R>;
  Relationships: []; // Relationship names require verification against actual DDL.
};
export interface Database {
  public: {
    Tables: {
      inventario: Table<{
        id: string;
        sku: string | null;
        marca: string;
        familia: string;
        subfamilia: string | null;
        modelo: string;
        clasificacion: string | null;
        estetica_score: number | null;
        especificaciones: Json | null;
        imei: string | null;
        numero_serie: string | null;
        bateria_porcentaje: number | null;
        bateria_ciclos: number | null;
        accesorios_incluidos: Json | null;
        imagenes: string[] | null;
        estado: string | null;
        costo: number | null;
        fecha_compra: string | null;
        proveedor_origen: string | null;
        forma_pago_compra: string | null;
        origen: string | null;
        precio_publicacion: number;
        precio_final_venta: number | null;
        comprador: string | null;
        forma_pago_venta: string | null;
        fecha_venta: string | null;
        utilidad_calculada: number | null;
        margen_calculado: number | null;
        dias_en_inventario: number | null;
        created_at: string | null;
        updated_at: string | null;
        descripcion_estetica: string | null;
        garantia: string | null;
        precio_minimo: number | null;
        destacado: boolean;
        etiqueta_comercial: string | null;
        mostrar_vendido: boolean;
        visible_catalogo: boolean;
        eliminado_en: string | null;
      }, 'id' | 'destacado' | 'mostrar_vendido' | 'visible_catalogo'>;
      precios_referencia: Table<{
        id: string;
        marca: string;
        modelo: string;
        capacidad: string | null;
        clasificacion: string | null;
        precio_referencia: number;
        ultima_actualizacion: string | null;
        precio_venta_estimado: number | null;
      }, 'id'>;
      catalogo_precios: Table<{
        box_id:string; marca:string; modelo:string; modelo_base:string; categoria:string; familia:string;
        capacidad:string; clasificacion:string; precio_referencia:number; precio_vale:number; precio_venta_estimado:number;
        fecha_extraccion:string; requiere_revision:boolean; ultima_actualizacion:string;
      }, 'modelo_base'|'capacidad'|'clasificacion'|'requiere_revision'|'ultima_actualizacion'>;
      historial_operaciones: Table<{
        id:string; entidad_id:string; tipo:string; antes:Json|null; despues:Json|null; motivo:string; fecha:string;
      }, 'id'|'fecha'>;
      cotizaciones_leads: Table<{
        id: string;
        cliente_nombre: string;
        cliente_whatsapp: string;
        tipo_operacion: string | null;
        inventario_id: string | null;
        trade_in_aprobado_en: string | null;
        equipo_marca: string;
        equipo_familia: string | null;
        equipo_modelo: string;
        clasificacion_declarada: string | null;
        especificaciones_declaradas: Json | null;
        accesorios_declarados: string | null;
        monto_oferta_preliminar: number | null;
        fecha_creacion: string | null;
        vigencia_hasta: string | null;
        estado_cotizacion: string | null;
        motivo_rechazo: string | null;
        monto_esperado: number | null;
        tiene_oferta_externa: boolean | null;
        fuente_oferta_externa: string | null;
        consentimiento_fecha: string | null;
        consentimiento_version: string | null;
        clasificacion_validada: string | null;
        monto_oferta_final: number | null;
        resultado_operacion: string | null;
        contrato_url: string | null;
        notas_revision: string | null;
        inventario_recibido_id:string|null;
        cierre_operacion:Json|null;
      }, 'id'>;
      citas: Table<{
        id: string;
        cotizacion_id: string | null;
        inventario_id: string | null;
        es_bloqueo: boolean;
        motivo_bloqueo: string | null;
        fecha_hora: string;
        lugar: string;
        preferencia_recepcion_valor: string | null;
        estado_cita: string | null;
        created_at: string | null;
        tipo: string | null;
        cliente_nombre: string | null;
        cliente_whatsapp: string | null;
        consentimiento_version: string | null;
        ajuste_plaza: number;
        duracion_minutos: number;
        motivo_estado:string|null;
      }, 'id' | 'ajuste_plaza' | 'duracion_minutos' | 'es_bloqueo'>;
      eventos_analitica: Table<{
        id: string;
        tipo_evento: string;
        datos_evento: Json | null;
        origen_dispositivo: string | null;
        fecha_evento: string | null;
      }, 'id'>;
      configuracion_stack: Table<{
        clave: string;
        valor: Json;
        updated_at: string;
      }, 'updated_at'>;
    };
    Views: { [_ in never]: never };
    Functions: {
      gestionar_solicitud_admin_stack:{Args:{p_id:string;p_datos:Json};Returns:Json};
      importar_catalogo_stack:{Args:{p_rows:Json};Returns:Json};
      resumen_catalogo_stack:{Args:{p_ids:Json};Returns:Json};
      concretar_operacion_stack:{Args:{p_id:string;p_datos:Json};Returns:Json};
      registrar_venta_stack:{Args:{p_id:string;p_datos:Json};Returns:Json};
      anular_venta_stack:{Args:{p_id:string;p_motivo:string};Returns:Json};
      reservar_cita_stack: { Args: { p_datos: Json }; Returns: Json };
      eliminar_inventario_admin_stack: { Args: { p_id:string; p_vinculados:boolean; p_cotizaciones:number; p_citas:number }; Returns: Json };
      eliminar_cita_admin_stack: { Args: { p_id: string }; Returns: Json };
      guardar_cita_admin_stack: { Args: { p_datos: Json }; Returns: Json };
      guardar_revision_cotizacion_stack: { Args: { p_id: string; p_revision: Json }; Returns: Json };
      actualizar_intencion_cotizacion_stack: { Args: { p_id: string; p_tipo: string; p_inventario_id: string | null }; Returns: Json };
      aprobar_trade_in_stack: { Args: { p_cotizacion_id: string }; Returns: Json };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
}
export type Tables<N extends keyof Database['public']['Tables']> = Database['public']['Tables'][N]['Row'];
export type TablesInsert<N extends keyof Database['public']['Tables']> = Database['public']['Tables'][N]['Insert'];
export type TablesUpdate<N extends keyof Database['public']['Tables']> = Database['public']['Tables'][N]['Update'];
