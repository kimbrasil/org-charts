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
This is a WordPress plugin. Place the `org-charts` directory in your WordPress plugins folder.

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

[View the main plugin file](/home/kimbrasil/coding/org-charts/org-charts.php)