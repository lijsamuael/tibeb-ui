#!/usr/bin/env node

import { Command } from "commander"
import chalk from "chalk"
import { initCommand, ensureInitialized, ensureRegistryFile } from "./commands/init.js"
import { addCommand, addMultipleComponents, interactiveAdd } from "./commands/add.js"
import { listCommand, listWithFilter, listInstalledComponents } from "./commands/list.js"

const program = new Command()

// CLI metadata
program
  .name("tibebui")
  .description("Tibeb UI CLI for managing UI components")
  .version("0.1.5")

// Override command execution to ensure initialization
const originalCommand = program.command
program.command = function(name, description, opts) {
  const cmd = originalCommand.call(this, name, description, opts)
  
  // Skip for init command
  if (name === 'init') return cmd

  const originalAction = cmd._actionHandler
  cmd.action(async (...args) => {
    if (!(await ensureInitialized())) {
      process.exit(1)
    }
    await ensureRegistryFile()
    return originalAction(...args)
  })
  return cmd
}

// Init command
program
  .command("init")
  .description("Initialize a new Tibeb UI project")
  .option("-f, --force", "Force initialization even if already initialized")
  .action(initCommand)

// Add command
program
  .command("add [components...]")
  .description("Add one or more components to your project")
  .option("-i, --interactive", "Use interactive mode to select components")
  .option("-f, --force", "Force overwrite existing components")
  .option("-t, --type <type>", "Specify component type (atoms, molecules, organisms)")
  .action(async (components, options) => {
    if (options.interactive) {
      await interactiveAdd(options)
    } else if (components && components.length > 0) {
      if (components.length === 1) {
        await addCommand(components[0], options)
      } else {
        await addMultipleComponents(components, options)
      }
    } else {
      console.error(chalk.red("❌ Please specify at least one component to add"))
      program.help()
    }
  })

// List command
program
  .command("list")
  .description("List all available components")
  .option("-i, --installed", "List only installed components")
  .option("-t, --type <type>", "Filter components by type (atoms, molecules, organisms)")
  .action(async (options) => {
    if (options.installed) {
      await listInstalledComponents(options)
    } else {
      await listCommand(options)
      console.error(chalk.red(`List failed: ${error.message}`))
      process.exit(1)
    }
  })

// Help command customization
program.configureHelp({
  sortSubcommands: true,
  subcommandTerm: (cmd) => cmd.name() + " " + cmd.usage(),
})

// Custom help
program.on("--help", () => {
  console.log("")
  console.log(chalk.blue.bold("Examples:"))
  console.log(chalk.gray("  $ tibebui init                    # Initialize project"))
  console.log(chalk.gray("  $ tibebui list                    # List all components"))
  console.log(chalk.gray("  $ tibebui list atoms              # List only atoms"))
  console.log(chalk.gray("  $ tibebui list --installed        # List installed components"))
  console.log(chalk.gray("  $ tibebui add button              # Add button component"))
  console.log(chalk.gray("  $ tibebui add button card         # Add multiple components"))
  console.log(chalk.gray("  $ tibebui add --interactive       # Interactive selection"))
  console.log("")
  console.log(chalk.blue.bold("Documentation:"))
  console.log(chalk.gray("  Registry: https://github.com/Dagi1995/Design-system-tibeb"))
  console.log("")
})

// Handle unknown commands
program.on("command:*", (operands) => {
  console.error(chalk.red(`Unknown command: ${operands[0]}`))
  console.log(chalk.gray(`Run ${chalk.cyan("tibebui --help")} for available commands`))
  process.exit(1)
})

// Handle no command provided
if (process.argv.length <= 2) {
  console.log(chalk.blue.bold("🎨 Tibeb Design System CLI"))
  console.log(chalk.gray("A CLI tool for managing Tibeb Design System components\n"))
  program.help()
}

// Global error handler
process.on("uncaughtException", (error) => {
  console.error(chalk.red(`\n❌ Unexpected error: ${error.message}`))
  console.log(chalk.gray("Please report this issue at: https://github.com/Dagi1995/Design-system-tibeb/issues"))
  process.exit(1)
})

process.on("unhandledRejection", (reason, promise) => {
  console.error(chalk.red(`\n❌ Unhandled promise rejection: ${reason}`))
  console.log(chalk.gray("Please report this issue at: https://github.com/Dagi1995/Design-system-tibeb/issues"))
  process.exit(1)
})

// Parse command line arguments
program.parse()
