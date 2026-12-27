# frontend/Dockerfile — referensi multi-stage (belum diuji)

# ---------- Tahap 1: Build produksi dengan Node ----------
FROM node:22-alpine AS build

WORKDIR /app

# VITE_* dibaca saat `vite build`, jadi harus tersedia sebagai ARG/ENV di tahap build.
# Default http://localhost:8000 = alamat backend dari sudut pandang browser di host.
ARG VITE_API_URL=http://localhost:8000
ENV VITE_API_URL=${VITE_API_URL}

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---------- Tahap 2: Sajikan statis dengan Nginx ----------
FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
