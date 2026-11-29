# Organogramas

**Descrição:** Crie e exiba organogramas interativos e responsivos (DIV + conectores SVG em tempo real + arrastar e soltar livre) via shortcodes.

**Versão:** 2.3.4
**Autor:** Bruno Bicalho - UFMG
**Licença:** GPL-2.0+

## Funcionalidades
* Organogramas interativos e responsivos.
* Conectores SVG em tempo real.
* Funcionalidade de arrastar e soltar livre.
* Integração via shortcodes do WordPress.

## Instalação
Este é um plugin do WordPress. Coloque o diretório `org-charts` na pasta de plugins do WordPress.

## Uso
Use o shortcode do plugin no conteúdo do WordPress para exibir um organograma.

## Estrutura do Projeto
O projeto inclui os seguintes componentes principais:
- `org-charts.php`: Arquivo principal do plugin e bootstrap.
- `assets/`: Contém CSS (`admin.css`, `public.css`) e JavaScript (`admin.js`, `public.js`) para estilo e interatividade.
- `includes/`: Contém lógica central, como `class-orgcharts-csv.php` para manipulação de dados CSV.
- `templates/`: Contém arquivos de template como `admin-page.php` para a interface de administração.
- `languages/`: Arquivos de tradução (`.mo`, `.po`, `.pot`).

## Contribuição
Contribuições são bem-vindas. Consulte a licença para detalhes de uso.