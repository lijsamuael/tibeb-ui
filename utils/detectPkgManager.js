import fs from "fs-extra"
import path from "path"

/**
 * Detects the package manager used in the current project
 * @returns {Promise<'npm'|'yarn'|'pnpm'>}
 */
export async function detectPackageManager() {
  console.log("finding the logss")
  const cwd = process.cwd()

  // Check for lock files
  if (await fs.pathExists(path.join(cwd, "pnpm-lock.yaml"))) {
    return "pnpm"
  }

  if (await fs.pathExists(path.join(cwd, "yarn.lock"))) {
    return "yarn"
  }

  if (await fs.pathExists(path.join(cwd, "package-lock.json"))) {
    return "npm"
  }

  // Default to npm if no lock file is found
  return "npm"
}

/**
 * Gets the install command for the detected package manager
 * @param {string} pkgManager - The package manager
 * @param {string[]} packages - Array of packages to install
 * @returns {string}
 */
export function getInstallCommand(pkgManager, packages = []) {
  const packagesStr = packages.join(" ")

  switch (pkgManager) {
    case "yarn":
      return packages.length > 0 ? `yarn add ${packagesStr}` : "yarn install"
    case "pnpm":
      return packages.length > 0 ? `pnpm add ${packagesStr}` : "pnpm install"
    default:
      return packages.length > 0 ? `npm install ${packagesStr}` : "npm install"
  }
}
