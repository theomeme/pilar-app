/** Respostas fixas do modo simulado (ML_MOCK=1 fora de produção). Sem chamada ao Mercado Livre. */

export const CODIGO_SIMULADO = "codigo-simulado";

export const TOKEN_SIMULADO = {
  access_token: "token-acesso-simulado",
  refresh_token: "token-refresh-simulado",
  token_type: "bearer",
  expires_in: 21600,
  scope: "offline_access read write",
  user_id: 1001,
};

export const TOKEN_RENOVADO_SIMULADO = {
  access_token: "token-acesso-simulado-novo",
  refresh_token: "token-refresh-simulado-novo",
  token_type: "bearer",
  expires_in: 21600,
  scope: "offline_access read write",
  user_id: 1001,
};

export const USUARIO_SIMULADO = {
  id: 1001,
  nickname: "VENDEDOR_SIMULADO",
};

/** Anúncios fixos para o PR da importação; a conexão só usa token e usuário. */
export const ANUNCIOS_SIMULADOS = [
  {
    id: "MLB1001",
    title: "Jaqueta simulada",
    price: 35.9,
    available_quantity: 1,
    status: "active",
    permalink: "https://produto.mercadolivre.com.br/MLB1001",
  },
];
