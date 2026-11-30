FROM php:8.3-apache

RUN apt-get update && apt-get install -y --no-install-recommends libpq-dev libonig-dev \
    && docker-php-ext-install pdo_pgsql mbstring \
    && a2enmod rewrite \
    && rm -rf /var/lib/apt/lists/*

COPY backend/src/ /var/www/app/src/
COPY backend/database/ /var/www/app/database/
COPY backend/public/index.html /var/www/html/index.html
COPY backend/public/api/ /var/www/html/api/
COPY apache.conf /etc/apache2/conf-available/app.conf

RUN a2enconf app && chown -R www-data:www-data /var/www/html /var/www/app

EXPOSE 80
