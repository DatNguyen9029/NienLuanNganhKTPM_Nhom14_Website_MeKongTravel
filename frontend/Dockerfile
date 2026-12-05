FROM node:22-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Frontend gọi API qua /api; Nginx bên dưới sẽ chuyển tiếp sang backend.
ARG VITE_API_BASE_URL=/api
ARG VITE_DEMO_USER_PASSWORD=DemoUser123
ARG VITE_DEMO_ADMIN_PASSWORD=DemoAdmin123
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
ENV VITE_DEMO_USER_PASSWORD=${VITE_DEMO_USER_PASSWORD}
ENV VITE_DEMO_ADMIN_PASSWORD=${VITE_DEMO_ADMIN_PASSWORD}

RUN npm run build

FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
