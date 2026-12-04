# Busca de empresas com OpenStreetMap

A rota autenticada `/api/maps/search` consulta Overpass, sem Google Maps, Nominatim ou Gemini. A IA permanece opcional somente no botão Gerar com IA.

- Provedor público inicial: https://maps.vk.com/osm/tools/overpass/api/interpreter, listado em https://wiki.openstreetmap.org/wiki/Overpass_API . Pode ser trocado pela variável de servidor `OSM_OVERPASS_URL`.
- Uso moderado: buscas manuais, até 20 resultados, cache de 15 minutos e intervalo mínimo de 10 segundos por processo. Cache e limitação são locais à instância Vercel; não constituem um limite global entre instâncias. Para crescimento comercial, usar instância própria ou provedor dedicado, com limitação distribuída.
- Não usa autocomplete nem busca sistemática de cidades. A consulta é limitada a um município brasileiro, com UF opcional; recomenda-se informar Cidade, UF. Segmentos conhecidos usam categorias OSM, outros termos buscam o nome do estabelecimento.
- Telefones, sites e Instagram só são retornados quando cadastrados na fonte. Ausência de resultado não significa ausência de empresas na cidade. Não há avaliações OSM.
- Mapa interativo incorporado do OpenStreetMap mostra o pino da empresa selecionada. Não exige chave ou cartão. O iframe só é carregado quando há resultados com coordenadas.
- Atribuição e licença ODbL aparecem na tela, fontes e CSV. O provedor recebe cidade e segmento pesquisados; o mapa recebe as coordenadas exibidas. Não envie dados confidenciais nesses campos.
- Aplicar `supabase/migrations/20261204_openstreetmap_engine.sql` para aceitar a origem nos relatórios, preservando RLS e relatórios existentes. O campo legado google_maps_url guarda o link OSM; a origem legado google_maps permanece para compatibilidade do funil.
- Servidores públicos não oferecem garantia de disponibilidade. Erros de cota, tempo limite e indisponibilidade são exibidos, sem alternar silenciosamente para IA ou dados simulados.
