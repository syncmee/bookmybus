{{- define "bmb.env" -}}
{{- if or (eq . "api") (eq . "publisher") (eq . "migrate") }}
- name: BMB_DATABASE_URL
  valueFrom:
    secretKeyRef: {name: booking-db, key: url}
{{- end }}
{{- if or (eq . "consumer") (eq . "worker") (eq . "inbox") }}
- name: BMB_NOTIFICATION_DATABASE_URL
  valueFrom:
    secretKeyRef: {name: notification-db, key: url}
{{- end }}
{{- if or (eq . "inbox") (eq . "metrics") }}
- name: BMB_METRICS_DATABASE_URL
  valueFrom:
    secretKeyRef: {name: metrics-db, key: url}
{{- end }}
{{- if or (eq . "api") (eq . "metrics") }}
- name: BMB_METRICS_TOKEN
  valueFrom:
    secretKeyRef: {name: metrics-scrape, key: token}
{{- end }}
{{- if or (eq . "api") (eq . "worker") }}
- name: BMB_NOTIFICATION_TOKEN
  valueFrom:
    secretKeyRef: {name: contact, key: token}
{{- end }}
{{- if or (eq . "publisher") (eq . "consumer") (eq . "metrics") }}
- {name: BMB_KAFKA_BOOTSTRAP_SERVERS, value: "kafka:9092"}
{{- end }}
{{- if eq . "worker" }}
- {name: BMB_BOOKING_API_URL, value: "http://api:8000"}
{{- end }}
{{- if eq . "api" }}
- {name: BMB_SECURE_COOKIE, value: "false"}
- {name: BMB_DEMO_CHECKOUT, value: "true"}
- {name: BMB_REDIS_URL, value: "redis://redis:6379/0"}
{{- end }}
{{- end }}

{{- define "bmb.resources" -}}
requests: {cpu: 50m, memory: 96Mi}
limits: {cpu: "1", memory: 512Mi}
{{- end }}
