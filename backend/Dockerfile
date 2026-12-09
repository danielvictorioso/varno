# syntax=docker/dockerfile:1

# dev: hot reload with dotnet watch (source is bind-mounted by the compose override)
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS dev
WORKDIR /src
EXPOSE 8080
ENTRYPOINT ["dotnet", "watch", "run", "--project", "src/Store.Api", "--non-interactive"]

# build: restore from project files only (cache-friendly), publish the API and build the migration bundle
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY Directory.Build.props Directory.Packages.props Store.slnx ./
COPY .config/ .config/
COPY src/Store.Api/Store.Api.csproj src/Store.Api/
COPY tests/Store.Tests/Store.Tests.csproj tests/Store.Tests/
RUN dotnet restore src/Store.Api/Store.Api.csproj && dotnet tool restore
COPY src/ src/
RUN dotnet publish src/Store.Api/Store.Api.csproj -c Release --no-restore -o /out/api \
 && dotnet ef migrations bundle --project src/Store.Api --self-contained -r linux-musl-x64 --force -o /out/efbundle

# migrate: self-contained efbundle, reads ConnectionStrings__Default
FROM mcr.microsoft.com/dotnet/runtime-deps:10.0-alpine AS migrate
RUN apk add --no-cache krb5-libs
WORKDIR /app
COPY --from=build /out/efbundle ./efbundle
CMD ["./efbundle"]

# runtime: the API, non-root, port 8080
FROM mcr.microsoft.com/dotnet/aspnet:10.0-alpine AS runtime
WORKDIR /app
RUN apk add --no-cache krb5-libs
ENV ASPNETCORE_URLS=http://+:8080 DOTNET_EnableDiagnostics=0 Media__Root=/app/media
COPY --from=build /out/api ./
# the media-data volume mounts here; the app user owns it so uploads can be written
RUN mkdir -p /app/media && chown $APP_UID:$APP_UID /app/media
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "Store.Api.dll"]
