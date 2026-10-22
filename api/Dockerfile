# Build: docker build -t rolling-now-api api/   Run: see README (needs DATABASE_URL, DATABASE_USER, DATABASE_PASSWORD and the API keys).
FROM eclipse-temurin:25-jdk AS build
WORKDIR /src
COPY .mvn .mvn
COPY mvnw pom.xml ./
RUN ./mvnw -q -B dependency:go-offline
COPY src src
RUN ./mvnw -q -B -DskipTests package && mv target/api-*.jar /app.jar

FROM eclipse-temurin:25-jre
RUN useradd --system --uid 10001 app
USER app
COPY --from=build /app.jar /app.jar
EXPOSE 8080
# Fits a 512 MB instance; raise it if the host gives more memory.
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=70", "-jar", "/app.jar"]
