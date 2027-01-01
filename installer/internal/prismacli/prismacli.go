package prismacli

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

const npxFallback = "npx"

type packageJSON struct {
	Version string `json:"version"`
}

func clientVersion(installPath string) string {
	candidates := []string{
		filepath.Join(installPath, "node_modules", "@prisma", "client", "package.json"),
		filepath.Join(installPath, "packages", "db", "node_modules", "@prisma", "client", "package.json"),
	}
	for _, candidate := range candidates {
		data, err := os.ReadFile(candidate)
		if err != nil {
			continue
		}
		var pkg packageJSON
		if err := json.Unmarshal(data, &pkg); err != nil {
			continue
		}
		if pkg.Version != "" {
			return pkg.Version
		}
	}
	return ""
}

// ResolvePath finds the prisma binary/script under installPath.
// Returns "npx" if no candidate exists (caller runs via npx prisma).
func ResolvePath(installPath string) string {
	candidates := []string{
		filepath.Join(installPath, "node_modules", ".bin", "prisma"),
		filepath.Join(installPath, "packages", "db", "node_modules", ".bin", "prisma"),
		filepath.Join(installPath, "node_modules", ".pnpm", "node_modules", ".bin", "prisma"),
	}

	if version := clientVersion(installPath); version != "" {
		candidates = append(candidates, filepath.Join(
			installPath, "node_modules", ".pnpm", "prisma@"+version, "node_modules", "prisma", "build", "index.js",
		))
	}

	if runtime.GOOS == "windows" {
		winCandidates := make([]string, 0, len(candidates)*2)
		for _, c := range candidates {
			if strings.HasSuffix(c, ".js") {
				winCandidates = append(winCandidates, c)
			} else {
				winCandidates = append(winCandidates, c+".cmd", c)
			}
		}
		candidates = winCandidates
	}

	for _, candidate := range candidates {
		if _, err := os.Stat(candidate); err == nil {
			return candidate
		}
	}
	return npxFallback
}

// SchemaPath returns the default Prisma schema location in an engine install.
func SchemaPath(installPath string) string {
	return filepath.Join(installPath, "packages", "db", "prisma", "schema.prisma")
}

// RunMigrateDeploy runs prisma migrate deploy using the resolved binary path.
func RunMigrateDeploy(installPath, dbURL string) error {
	schemaPath := SchemaPath(installPath)
	prismaPath := ResolvePath(installPath)
	fmt.Printf("  Prisma path: %s\n", prismaPath)

	var cmd *exec.Cmd
	switch {
	case prismaPath == npxFallback:
		version := clientVersion(installPath)
		if version == "" {
			return fmt.Errorf("prisma CLI not found and @prisma/client version could not be read")
		}
		cmd = exec.Command("npx", "prisma@"+version, "migrate", "deploy", "--schema", schemaPath)
	case strings.HasSuffix(prismaPath, ".js"):
		cmd = exec.Command("node", prismaPath, "migrate", "deploy", "--schema", schemaPath)
	default:
		cmd = exec.Command(prismaPath, "migrate", "deploy", "--schema", schemaPath)
	}

	cmd.Env = append(os.Environ(), "DATABASE_URL="+dbURL)
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	return cmd.Run()
}
