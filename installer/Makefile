ROOT := $(abspath ..)
VERSION := $(shell node -p "require('$(ROOT)/package.json').version")

.PHONY: version
version:
	node $(ROOT)/scripts/write-go-version.mjs

# Production builds (no dev flags)
build-all: version build-windows build-mac-arm build-mac-intel build-linux

build-windows: version
	GOOS=windows GOARCH=amd64 go build \
	  -ldflags="-s -w -X main.VERSION=$(VERSION)" \
	  -o dist/dflow-installer-windows-amd64.exe .

build-mac-arm: version
	GOOS=darwin GOARCH=arm64 go build \
	  -ldflags="-s -w -X main.VERSION=$(VERSION)" \
	  -o dist/dflow-installer-darwin-arm64 .

build-mac-intel: version
	GOOS=darwin GOARCH=amd64 go build \
	  -ldflags="-s -w -X main.VERSION=$(VERSION)" \
	  -o dist/dflow-installer-darwin-amd64 .

build-linux: version
	GOOS=linux GOARCH=amd64 go build \
	  -ldflags="-s -w -X main.VERSION=$(VERSION)" \
	  -o dist/dflow-installer-linux-amd64 .

# Dev build — includes --wizard-only flag
build-dev: version
	go build -tags dev -o dist/dflow-installer-dev .

# Local production build (current platform)
build: version
	go build -ldflags="-X main.VERSION=$(VERSION)" -o dist/dflow-installer .

clean:
	rm -rf dist/
