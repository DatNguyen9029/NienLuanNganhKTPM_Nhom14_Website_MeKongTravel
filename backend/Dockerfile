FROM node:22-alpine

WORKDIR /app

# Cài dependency theo package-lock để bản dựng lặp lại được.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .

# Thư mục upload được mount bằng volume khi chạy Docker Compose.
RUN mkdir -p uploads/support-attachments uploads/destination-images

EXPOSE 3000

# Entrypoint chờ MySQL, tạo schema/migration, seed dữ liệu rồi mới chạy server.
CMD ["node", "docker/entrypoint.js"]
