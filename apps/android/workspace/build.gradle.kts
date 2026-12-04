plugins {
    id("com.android.application") version "8.7.3"
}

android {
    namespace = "com.javo.workspace"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.javo.workspace"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0-test"
    }

    // Privately sideloaded test build, signed with the local development key.
    buildTypes.named("release") {
        signingConfig = signingConfigs.getByName("debug")
    }

    sourceSets.getByName("main").res.srcDir("../app/src/main/res")
    buildFeatures.buildConfig = true

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
