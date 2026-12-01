# ── Stage 1: deps ─────────────────────────────────────────────────────────────
FROM node:20-bookworm AS deps

WORKDIR /app
COPY package*.json ./
RUN set -eux; \
    npm config set fetch-retries 5; \
    npm config set fetch-retry-factor 2; \
    npm config set fetch-retry-mintimeout 20000; \
    npm config set fetch-retry-maxtimeout 120000; \
    i=1; \
    until [ "$i" -gt 3 ]; do \
      npm ci --no-audit --no-fund && break; \
      if [ "$i" -eq 3 ]; then \
        echo "npm ci failed after $i attempts"; \
        exit 1; \
      fi; \
      echo "npm ci failed (attempt $i), retrying in 10s..."; \
      i=$((i + 1)); \
      sleep 10; \
    done

# ── Stage 2: dev runtime (AMC + TeX + Perl) ───────────────────────────────────
FROM node:20-bookworm

# ─────── System packages ──────────────────────────────────────────────────────
RUN apt-get update && apt-get install -y --no-install-recommends \
    # AMC runtime deps
    auto-multiple-choice \
    # LaTeX full (needed by AMC)
    texlive-latex-extra \
    texlive-fonts-recommended \
    texlive-fonts-extra \
    texlive-xetex \
    texlive-lang-french \
    texlive-lang-arabic \
    # Linux Libertine fonts (required by AMC default template)
    fonts-linuxlibertine \
    # Perl modules needed by AMC
    perl \
    libimage-exiftool-perl \
    libdbix-class-perl \
    libdbd-pg-perl \
    libnetpbm11 \
    netpbm \
    libopenoffice-oodoc-perl \
    # Image processing
    imagemagick \
    ghostscript \
    poppler-utils \
    qpdf \
    # Utilities
    curl \
    git \
    smbclient \
    # Python + pikepdf for PDF stamping + opencv for scan validation + pdfplumber for AI text extraction
    python3 \
    python3-pip \
    python3-pikepdf \
    python3-numpy \
    && pip3 install --no-cache-dir --break-system-packages opencv-python-headless pdfplumber \
    && rm -rf /var/lib/apt/lists/*

# ImageMagick policy: allow PDF read/write (needed by AMC)
RUN sed -i 's|<policy domain="coder" rights="none" pattern="PDF" />|<policy domain="coder" rights="read|write" pattern="PDF" />|g' \
    /etc/ImageMagick-6/policy.xml || true

WORKDIR /app

# Copy pre-installed node_modules from deps stage
COPY --from=deps /app/node_modules ./node_modules

# Copy package manifest and application source
COPY package.json ./
COPY src ./src
COPY scripts ./scripts

# Development default (nodemon); production uses `command: npm start`
CMD ["npm", "run", "dev"]
