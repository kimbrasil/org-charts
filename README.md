# Plugin de Organogramas

**Descrição:** Crie e exiba organogramas interativos e responsivos (utilizando DIVs, conectores SVG em tempo real e funcionalidade de arrastar e soltar) por meio de *shortcodes*.

**Versão:** 2.3.4
**Autor:** Bruno Bicalho - UFMG
**Licença:** GPL-2.0+

## Funcionalidades
* Organogramas interativos e responsivos.
* Conectores SVG em tempo real.
* Funcionalidade de arrastar e soltar (*drag-and-drop*).
* Integração via *shortcodes* do WordPress.

## Instalação
Este é um plugin para WordPress. Coloque o diretório `org-charts` na pasta de plugins do seu WordPress, ou instale o zip deste repositório a partir do instalador de plugins.

## Como usar
Utilize o *shortcode* do plugin no conteúdo do seu WordPress para exibir um organograma.

## Estrutura do Projeto
O projeto inclui os seguintes componentes principais:
- `org-charts.php`: Arquivo principal do plugin e inicializador (*bootstrap*).
- `assets/`: Contém arquivos CSS (`admin.css`, `public.css`) e JavaScript (`admin.js`, `public.js`) para estilização e interatividade.
- `includes/`: Contém a lógica central, como o arquivo `class-orgcharts-csv.php` para o processamento de dados em formato CSV.
- `templates/`: Contém arquivos de modelo (*templates*), como `admin-page.php`, para a interface administrativa.
- `languages/`: Arquivos de tradução (`.mo`, `.po`, `.pot`).

## Contribuições
Contribuições são bem-vindas. Consulte a licença para obter detalhes sobre o uso.

____________________________


# Organogramas Plugin

**Description:** Create and display interactive, responsive organizational charts (DIV + real-time SVG connectors + free drag-and-drop) via shortcodes.

**Version:** 2.3.4
**Author:** Bruno Bicalho - UFMG
**License:** GPL-2.0+

## Features
* Interactive and responsive organizational charts.
* Real-time SVG connectors.
* Free drag-and-drop functionality.
* Integration via WordPress shortcodes.

## Installation
This is a WordPress plugin. Place the `org-charts` directory in your WordPress plugins folder, or install the zip of this repository in the WP plugin upload installer.

## Usage
Use the plugin's shortcode within your WordPress content to display an organizational chart.

## Project Structure
The project includes the following main components:
- `org-charts.php`: Main plugin file and bootstrap.
- `assets/`: Contains CSS (`admin.css`, `public.css`) and JavaScript (`admin.js`, `public.js`) for styling and interactivity.
- `includes/`: Contains core logic, such as `class-orgcharts-csv.php` for CSV data handling.
- `templates/`: Contains template files like `admin-page.php` for the admin interface.
- `languages/`: Translation files (`.mo`, `.po`, `.pot`).

## Contributing
Contributions are welcome. Please refer to the license for details on usage.