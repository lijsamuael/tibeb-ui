# Tibeb UI

A powerful CLI tool for managing and installing UI components in your project.

## Features

- 🚀 Add UI components with a single command
- 🛠️ Automatic dependency management
- 🔄 Keep components up-to-date
- 🎨 Supports various UI component types (atoms, molecules, organisms)

## Installation

```bash
# Install globally
npm install -g tibeb-ui

# Or use with npx
npx tibeb-ui@latest
```

## Usage

### Add a component

```bash
tibebui add [component-name]

# Example
tibebui add button
tibebui add card
tibebui add dropdown
```

### List available components

```bash
tibebui list
```

## Configuration

Create a `.tibebrc` file in your project root to customize the component directory and other settings:

```json
{
  "componentDir": "src/components",
  "typescript": true,
  "css": "tailwind"
}
```

## Available Components

### Atoms
- Button
- Input
- Label
- ... and more!

## Contributing

Contributions are welcome! Please read our [contributing guidelines](CONTRIBUTING.md) to get started.

## License

MIT
