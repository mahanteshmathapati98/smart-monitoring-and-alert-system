pipeline {
    agent any

    environment {
        COMPOSE_PROJECT_NAME = 'smart-server-monitoring'
        NODE_ENV = 'test'
    }

    options {
        timestamps()
        timeout(time: 25, unit: 'MINUTES')
        disableConcurrentBuilds()
    }

    stages {
        stage('1. Checkout Source Code') {
            steps {
                checkout scm
            }
        }

        stage('2. Install Dependencies') {
            parallel {
                stage('Backend Dependencies') {
                    steps {
                        dir('backend') {
                            sh 'npm ci'
                        }
                    }
                }
                stage('Frontend Dependencies') {
                    steps {
                        dir('frontend') {
                            sh 'npm ci'
                        }
                    }
                }
                stage('Python Dependencies') {
                    steps {
                        dir('python-monitor') {
                            sh 'python3 -m pip install --no-cache-dir -r requirements.txt'
                        }
                    }
                }
            }
        }

        stage('3. Run Linting') {
            parallel {
                stage('Lint Backend') {
                    steps {
                        dir('backend') {
                            sh 'npm run lint'
                        }
                    }
                }
                stage('Lint Frontend') {
                    steps {
                        dir('frontend') {
                            sh 'npm run lint'
                        }
                    }
                }
                stage('Check Python Syntax') {
                    steps {
                        dir('python-monitor') {
                            sh 'python3 -m py_compile monitor.py anomaly_detection.py'
                        }
                    }
                }
            }
        }

        stage('4. Execute Automated Tests') {
            parallel {
                stage('Backend Tests') {
                    steps {
                        dir('backend') {
                            sh 'npm test'
                        }
                    }
                }
                stage('Python Anomaly Tests') {
                    steps {
                        dir('tests/python') {
                            sh 'python3 -m unittest discover -s . -p "test_*.py" -v'
                        }
                    }
                }
            }
        }

        stage('5. Build Frontend') {
            steps {
                dir('frontend') {
                    sh 'npm run build'
                }
            }
        }

        stage('6. Verify Backend Startup & Build') {
            steps {
                dir('backend') {
                    sh 'node -c server.js && node -c app.js'
                }
            }
        }

        stage('7. Build Docker Images') {
            steps {
                sh 'docker compose build'
            }
        }

        stage('8. Deploy Using Docker Compose') {
            steps {
                sh '''
                  if [ ! -f .env ]; then cp .env.example .env; fi
                  docker compose up -d --remove-orphans
                '''
            }
        }

        stage('9. Perform Health Checks') {
            steps {
                sh '''
                  sleep 15
                  curl -fsS http://localhost:5000/api/monitoring/health
                  curl -fsS http://localhost:9090/-/healthy
                  curl -fsS http://localhost:9093/-/healthy
                  curl -fsS http://localhost:3001/api/health
                  curl -fsS http://localhost:8001/health
                  curl -fsS http://localhost:3000 >/dev/null
                '''
            }
        }
    }

    post {
        success {
            echo 'Pipeline completed successfully: all tests, builds, and health checks passed.'
        }
        failure {
            echo 'Pipeline failed. Inspect stage logs and container output.'
            sh 'docker compose logs --tail=50 || true'
        }
    }
}
