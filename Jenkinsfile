pipeline {
    agent any

    environment {
        APP_NAME = "kapanlibur-api"
        IMAGE_NAME = "${env.DOCKER_HUB_USER}/${APP_NAME}"
        TARGET_NODE = "${env.DEPLOY_TARGET_IP}"
        SSH_CREDS = "jenkins-deploy-ssh"
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Build & Push') {
            steps {
                script {
                    def dockerImage = docker.build("${IMAGE_NAME}:latest")
                    withCredentials([usernamePassword(credentialsId: 'docker-hub-creds', usernameVariable: 'DOCKER_USER', passwordVariable: 'DOCKER_PASS')]) {
                        sh '''
                            export DOCKER_CONFIG="$(mktemp -d)"
                            trap 'rm -rf "$DOCKER_CONFIG"' EXIT
                            umask 077
                            printf '{"auths":{"https://index.docker.io/v1/":{"auth":"%s"}}}' "$(printf '%s:%s' "$DOCKER_USER" "$DOCKER_PASS" | base64 -w0)" > "$DOCKER_CONFIG/config.json"
                            docker push "${IMAGE_NAME}:latest"
                        '''
                    }
                }
            }
        }

        stage('Deploy (via SSH)') {
            steps {
                sshagent([SSH_CREDS]) {
                    sh """
                        ssh -o StrictHostKeyChecking=no jenkins-deploy@${TARGET_NODE} "
                            docker pull ${IMAGE_NAME}:latest && \
                            docker stop ${APP_NAME} || true && \
                            docker rm ${APP_NAME} || true && \
                            docker run -d \
                                --name ${APP_NAME} \
                                -p 3000:3000 \
                                --restart unless-stopped \
                                ${IMAGE_NAME}:latest && \
                            docker image prune -f
                        "
                    """
                }
            }
        }
    }

    post {
        always {
            sh "docker image prune -f"
        }
        success {
            echo "Successfully deployed to http://${TARGET_NODE}:3000"
        }
    }
}
